#!/usr/bin/env node
/**
 * Memory watcher for the all-in-one container (docs/MEMORY.md).
 *
 * 1. Conversation summaries: when a conversation finishes a turn, store a
 *    short note (title, task, outcome, working dir) in the shared Qdrant
 *    memory through mcp-server-qdrant, so later agents can find it.
 * 3. Project docs: README, AGENTS.md, docs/, wiki/ and the graphify report
 *    of every repository are kept in memory (re-ingested when they change),
 *    so agents find the project's knowledge with qdrant-find.
 * Every note records its workspace (repo root), folder and, for Telegram,
 * its chat/topic, so memory_search keeps them apart; notes from before that
 * are backfilled once at startup. The team protocol (agent-quality-lib
 * installAlwaysOn) is installed for every agent, OpenHands UI included.
 * 2. Graphify on commit: install graphify's git hooks in every repository
 *    under the projects folder, so each commit re-indexes the code graph
 *    (code only, no LLM), and build the first graph when there is none.
 *
 * Env:
 *   OH_AGENT_SERVER_URL, OH_SESSION_API_KEY   agent-server access
 *   QDRANT_URL                                required for summaries
 *   MEMORY_COLLECTION, MEMORY_EMBEDDING_MODEL, FASTEMBED_CACHE_PATH
 *   MEMORY_AUTO_SUMMARY=false                 turn summaries off
 *   MEMORY_SUMMARY_BACKFILL (20)              recent conversations summarized
 *                                             on the very first run
 *   MEMORY_POLL_MS (30000)                    conversation poll interval
 *   GRAPHIFY_AUTO_HOOKS=false                 turn graphify hooks off
 *   GRAPHIFY_PROJECTS_DIR (/projects), GRAPHIFY_SCAN_MS (300000)
 *   MEMORY_INGEST_DOCS=false                  turn project-doc ingestion off
 *   MEMORY_INGEST_MS (600000)                 project-doc scan interval
 *   MEMORY_WATCHER_STATE                      state file path
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { promisify } from "node:util";

import {
  QualityStore,
  alwaysOnTargets,
  installAlwaysOn,
} from "./agent-quality-lib.mjs";
import {
  QdrantRest,
  buildChunkNotes,
  dedupeSummaries,
  ensureMemoryIndexes,
  memoryWhere,
  projectDocs,
  readSourceFile,
  sha,
  storeNotes,
} from "./knowledge-lib.mjs";
import { buildMemoryMcpServer } from "./register-memory-mcp.mjs";
import {
  buildConversationNote,
  completedTurns,
  findGitRepos,
  inferWhere,
  keepGraphifyLocal,
  loadState,
  McpStdioClient,
  needsSummary,
  saveState,
  snapshotRepoFiles,
} from "./memory-watcher-lib.mjs";

const execFileAsync = promisify(execFile);
const env = process.env;
const log = (msg) => console.log(`[memory-watcher] ${msg}`);

const base = (env.OH_AGENT_SERVER_URL || "http://127.0.0.1:18000").replace(
  /\/+$/,
  "",
);
const headers = env.OH_SESSION_API_KEY
  ? { "X-Session-API-Key": env.OH_SESSION_API_KEY }
  : {};
const statePath = env.MEMORY_WATCHER_STATE || ".memory-watcher-state.json";
const summariesOn =
  env.MEMORY_AUTO_SUMMARY !== "false" && Boolean(env.QDRANT_URL);
const hooksOn = env.GRAPHIFY_AUTO_HOOKS !== "false";
const pollMs = Number(env.MEMORY_POLL_MS) || 30_000;
const scanMs = Number(env.GRAPHIFY_SCAN_MS) || 300_000;
const backfill = Number(env.MEMORY_SUMMARY_BACKFILL ?? 20);
const docsOn = env.MEMORY_INGEST_DOCS !== "false" && Boolean(env.QDRANT_URL);
const ingestMs = Number(env.MEMORY_INGEST_MS) || 600_000;
const rest = env.QDRANT_URL
  ? new QdrantRest({
      url: env.QDRANT_URL,
      collection: env.MEMORY_COLLECTION || "agent-memory",
    })
  : null;
// Comma-separated folders; each is a repo itself or holds repos (3 levels).
const projectsDirs = (env.GRAPHIFY_PROJECTS_DIR || "/projects")
  .split(",")
  .map((dir) => dir.trim())
  .filter(Boolean);

const state = loadState(statePath);
let mcp = null;

async function api(path) {
  const res = await fetch(`${base}${path}`, { headers });
  if (!res.ok) throw new Error(`GET ${path} → HTTP ${res.status}`);
  return res.json();
}

async function memoryClient() {
  if (mcp?.running) return mcp;
  const server = buildMemoryMcpServer(env);
  mcp = new McpStdioClient({ command: server.command, env: server.env });
  await mcp.start();
  return mcp;
}

async function summarize(conversation) {
  const id = conversation.id;
  const entry = (state.conversations[id] ??= {});
  const previousTime = entry.lastFinishId ? null : entry.updatedAt;
  const collected = [];
  let pageId;
  let reachedKnownEvent = false;
  do {
    const params = new URLSearchParams({
      limit: "100",
      sort_order: "TIMESTAMP_DESC",
    });
    if (pageId) params.set("page_id", pageId);
    const page = await api(
      `/api/conversations/${encodeURIComponent(id)}/events/search?${params}`,
    );
    for (const event of page.items ?? []) {
      if (event.id === entry.lastFinishId) {
        reachedKnownEvent = true;
        break;
      }
      collected.push(event);
      if (
        previousTime &&
        event.kind === "MessageEvent" &&
        event.source === "user" &&
        Date.parse(event.timestamp) <= Date.parse(previousTime)
      ) {
        reachedKnownEvent = true;
        break;
      }
    }
    pageId = page.next_page_id;
  } while (pageId && !reachedKnownEvent);

  let stored = 0;
  for (const turn of completedTurns(collected.reverse(), previousTime)) {
    if (turn.response) {
      const filter = {
        must: [
          { key: "metadata.conversation_id", match: { value: id } },
          { key: "metadata.turn_id", match: { value: turn.id } },
        ],
      };
      if (!(await rest.count(filter))) {
        const client = await memoryClient();
        await client.callTool(
          "qdrant-store",
          buildConversationNote({
            conversation: {
              ...conversation,
              execution_status: "finished",
              updated_at: turn.timestamp,
            },
            firstUserText: turn.prompt,
            finalResponse: turn.response,
            turnId: turn.id,
          }),
        );
        stored++;
      }
    }
    entry.lastFinishId = turn.id;
  }
  entry.updatedAt = conversation.updated_at;
  return stored;
}

async function pollConversations() {
  const page = await api(
    "/api/conversations/search?limit=50&sort_order=UPDATED_AT_DESC",
  );
  let candidates = (page?.items ?? []).filter((c) =>
    needsSummary(c, state.conversations[c.id]),
  );
  if (!state.initialized) {
    // First run: summarize only the most recent ones, mark the rest as seen.
    const keep = new Set(candidates.slice(0, backfill).map((c) => c.id));
    for (const c of page?.items ?? []) {
      if (!keep.has(c.id)) {
        state.conversations[c.id] = { updatedAt: c.updated_at };
      }
    }
    candidates = candidates.filter((c) => keep.has(c.id));
    state.initialized = true;
  }
  let stored = 0;
  for (const c of candidates) {
    try {
      stored += await summarize(c);
    } catch (err) {
      log(`summary for ${c.id} failed: ${err.message}`);
      if (!mcp?.running) mcp = null;
    }
  }
  if (stored)
    log(`stored ${stored} conversation summar${stored === 1 ? "y" : "ies"}`);
  saveState(statePath, state);
}

async function scanRepos() {
  const repos = [
    ...new Set(projectsDirs.flatMap((dir) => findGitRepos(dir, 3))),
  ];
  for (const repo of repos) {
    if (state.repos[repo]?.hooks) continue;
    try {
      const before = snapshotRepoFiles(repo);
      await execFileAsync("graphify", ["hook", "install"], {
        cwd: repo,
        timeout: 60_000,
      });
      keepGraphifyLocal(repo, before);
      state.repos[repo] = { hooks: true, at: new Date().toISOString() };
      log(`graphify hooks installed in ${repo}`);
      if (!existsSync(join(repo, "graphify-out", "graph.json"))) {
        // First graph now; later commits keep it current through the hook.
        execFile(
          "graphify",
          ["update", "."],
          {
            cwd: repo,
            timeout: 30 * 60_000,
            env: { ...env, PYTHONHASHSEED: "0" },
          },
          (err) =>
            log(
              err
                ? `initial graph for ${repo} failed: ${err.message}`
                : `initial graph built for ${repo}`,
            ),
        );
      }
    } catch (err) {
      state.repos[repo] = { hooks: false, error: err.message.slice(0, 200) };
      log(`graphify hook install failed in ${repo}: ${err.message}`);
    }
  }
  saveState(statePath, state);
}

/**
 * Keeps each repository's docs in memory: a changed file replaces its old
 * chunks. At most 40 files per pass, so a big first import spreads out.
 */
async function ingestProjectDocs() {
  state.docs ??= {};
  const repos = [
    ...new Set(projectsDirs.flatMap((dir) => findGitRepos(dir, 3))),
  ];
  let budget = 40;
  let stored = 0;
  for (const repo of repos) {
    for (const file of projectDocs(repo)) {
      if (budget <= 0) break;
      let text;
      try {
        text = readSourceFile(file);
      } catch {
        continue;
      }
      if (!text?.trim()) continue;
      const hash = sha(text);
      if (state.docs[file] === hash) continue;
      budget -= 1;
      const notes = buildChunkNotes({
        text,
        source: file,
        title: `${basename(repo)}/${relative(repo, file)}`,
        project: basename(repo),
        kind: "project-doc",
        // Shared by the whole workspace (no chat/topic).
        where: memoryWhere({ folder: repo }),
      });
      try {
        const client = await memoryClient();
        stored += await storeNotes(notes, {
          rest,
          store: (information, metadata) =>
            client.callTool("qdrant-store", { information, metadata }),
        });
        state.docs[file] = hash;
      } catch (err) {
        log(`ingesting ${file} failed: ${err.message}`);
        if (!mcp?.running) mcp = null;
      }
    }
  }
  if (stored) log(`ingested ${stored} project-doc chunk(s)`);
  saveState(statePath, state);
}

/** Gives old notes (no metadata.workspace) their workspace and folder. */
async function backfillWhere() {
  if (!rest || state.whereBackfilled) return;
  const repos = [
    ...new Set(projectsDirs.flatMap((dir) => findGitRepos(dir, 3))),
  ];
  let offset = null;
  let fixed = 0;
  do {
    const page = await rest.scroll({
      filter: { must: [{ is_empty: { key: "metadata.workspace" } }] },
      limit: 100,
      offset,
    });
    for (const point of page.points) {
      const where = inferWhere(point.payload?.metadata, repos);
      if (!where) continue;
      await rest.setMetadata([point.id], where);
      fixed += 1;
    }
    offset = page.next;
  } while (offset !== null);
  state.whereBackfilled = true;
  saveState(statePath, state);
  if (fixed) log(`gave ${fixed} older note(s) their workspace and folder`);
}

/** The team protocol + learned rules in every agent's permanent context. */
function installTeamProtocol() {
  if (env.MEMORY_ALWAYS_ON === "false") return;
  const learningDir =
    env.AGENT_LEARNING_DIR?.trim() ||
    join(dirname(statePath), "agent-learning");
  const written = installAlwaysOn(
    new QualityStore(learningDir).guardrails(),
    alwaysOnTargets(env, homedir()),
  );
  if (written.length) log(`team protocol always on in ${written.join(", ")}`);
}

function every(ms, fn, name) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (err) {
      log(`${name}: ${err.message}`);
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(tick, ms);
}

if (!summariesOn && !hooksOn && !docsOn) {
  log("nothing to do (summaries and graphify hooks are off)");
  process.exit(0);
}
async function maintainMemory() {
  if (!rest) return;
  await ensureMemoryIndexes(rest);
  if (env.MEMORY_DEDUPE === "false") return;
  const result = await dedupeSummaries(rest, { log });
  if (result.removed)
    log(
      `memory dedupe: removed ${result.removed} duplicate summary note(s) of ${result.scanned} scanned`,
    );
}
log(
  `summaries ${summariesOn ? "on" : "off"}, project docs ${docsOn ? "on" : "off"}, graphify hooks ${hooksOn ? `on (${projectsDirs.join(", ")})` : "off"}`,
);
installTeamProtocol();
maintainMemory().catch((err) => log(`memory maintenance: ${err.message}`));
backfillWhere().catch((err) => log(`backfill: ${err.message}`));
if (summariesOn) every(pollMs, pollConversations, "conversation poll");
if (hooksOn) every(scanMs, scanRepos, "repository scan");
if (docsOn) every(ingestMs, ingestProjectDocs, "project-doc ingestion");

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    mcp?.stop();
    process.exit(0);
  });
}
