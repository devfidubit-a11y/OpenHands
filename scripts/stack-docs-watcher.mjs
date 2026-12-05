#!/usr/bin/env node
/**
 * Stack docs watcher (docs/STACK_DOCS.md). A daemon that keeps the agents'
 * knowledge of Flutter, Node, Next.js, NestJS, Python, Rust, Go, C#/.NET,
 * C++, JavaScript/TypeScript and Java current on its own:
 *
 *  1. Every STACK_DOCS_INTERVAL_H hours (default 1) it reads current versions
 *     and discovers releases in the publishers' indexes.
 *  2. It persists a queue before fetching notes, saves them by release and
 *     indexes each release independently in shared Qdrant memory.
 *  3. It rewrites the always-on `stack-versions` note in every agent's
 *     context (OpenHands and Claude Code): the version table plus the rule
 *     to read version-specific docs through the Context7 MCP.
 *
 * Env: STACK_DOCS_STACKS (comma list, default all), STACK_DOCS_INTERVAL_H,
 * STACK_DOCS_STATE (JSON state file), QDRANT_URL / MEMORY_COLLECTION (no
 * Qdrant: only the note), STACK_DOCS_INGEST=false, CONTEXT7_MCP=false.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { alwaysOnTargets, installManagedNote } from "./agent-quality-lib.mjs";
import {
  QdrantRest,
  buildChunkNotes,
  fetchUrlText,
  htmlToText,
  storeNotes,
} from "./knowledge-lib.mjs";
import { McpStdioClient } from "./memory-watcher-lib.mjs";
import { buildMemoryMcpServer } from "./register-memory-mcp.mjs";
import {
  STACKS,
  buildStackNote,
  changedStacks,
  clipDocs,
  fetchVersions,
  selectStacks,
} from "./stack-docs-lib.mjs";
import { RELEASE_HISTORY, queueReleases } from "./stack-release-history.mjs";

const env = process.env;
const log = (msg) => console.log(`[stack-docs] ${msg}`);
const statePath = env.STACK_DOCS_STATE || ".stack-docs-state.json";
const archiveDir = join(dirname(statePath), "stack-docs-releases");
const intervalMs =
  Math.max(Number(env.STACK_DOCS_INTERVAL_H) || 1, 1) * 3_600_000;
const once = process.argv.includes("--once");
const keys = selectStacks(env.STACK_DOCS_STACKS);
const ingestOn = env.STACK_DOCS_INGEST !== "false" && Boolean(env.QDRANT_URL);
const rest = env.QDRANT_URL
  ? new QdrantRest({
      url: env.QDRANT_URL,
      collection: env.MEMORY_COLLECTION || "agent-memory",
    })
  : null;
const USER_AGENT = "agent-canvas-stack-docs/1";

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return fallback;
  }
}

function saveJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const staged = `${path}.${process.pid}.tmp`;
  writeFileSync(staged, `${JSON.stringify(value, null, 2)}\n`, { flush: true });
  renameSync(staged, path);
}

const feedCache = new Map();
async function get(url) {
  const previous = feedCache.get(url);
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      ...(previous?.etag ? { "If-None-Match": previous.etag } : {}),
      ...(previous?.modified ? { "If-Modified-Since": previous.modified } : {}),
      ...(url.startsWith("https://registry.npmjs.org/")
        ? { Accept: "application/vnd.npm.install-v1+json" }
        : {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 304 && previous) return previous.body;
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = await res.text();
  const etag = res.headers.get("etag");
  const modified = res.headers.get("last-modified");
  if (etag || modified) feedCache.set(url, { body, etag, modified });
  return body;
}

let mcp = null;
async function memoryClient() {
  if (mcp?.running) return mcp;
  const server = buildMemoryMcpServer(env);
  mcp = new McpStdioClient({ command: server.command, env: server.env });
  await mcp.start();
  return mcp;
}

/** Store one version of a source without overwriting its earlier versions. */
async function ingestPage(key, version, page) {
  const tag = `${key}@${version}`;
  const notes = buildChunkNotes({
    text: page.text,
    source: page.url,
    title: `${STACKS[key].label} ${version}: ${page.title}`,
    kind: "stack-docs",
    tags: [key, tag],
  });
  if (!notes.length) throw new Error("documentation page is empty");
  const client = await memoryClient();
  await rest.call("POST", "/points/delete?wait=true", {
    filter: {
      must: [
        { key: "metadata.type", match: { value: "stack-docs" } },
        { key: "metadata.source", match: { value: page.url } },
        { key: "metadata.tags", match: { value: tag } },
      ],
    },
  });
  return storeNotes(notes, {
    store: (information, metadata) =>
      client.callTool("qdrant-store", { information, metadata }),
  });
}

async function archivePage(key, version, url, pages, path, read) {
  let page = pages.find((item) => item.url === url);
  if (!page) {
    if (key === "go" && new URL(url).hash) {
      const html = await read(url.split("#")[0]);
      const section = html.split(`id="go${version}"`)[1]?.split("</p>")[0];
      if (!section) throw new Error("release entry is missing from Go history");
      page = {
        url,
        title: `Release notes for Go ${version}`,
        text: htmlToText(`<p${section}</p>`),
      };
    } else {
      page = await fetchUrlText(url, (source, init) =>
        fetch(source, { ...init, signal: AbortSignal.timeout(30_000) }),
      );
    }
    page.text = clipDocs(page.text).trim();
    if (!page.text) throw new Error("documentation page is empty");
    pages.push(page);
    saveJson(path, { stack: key, version, pages });
  }
  return page;
}

async function syncRelease(state, key, release, read) {
  const version = release.version;
  const path = join(archiveDir, key, `${encodeURIComponent(version)}.json`);
  const { pages } = readJson(path, { pages: [] });
  release.completed ??= [];
  const urls = [...new Set(release.docs.filter(Boolean))];
  for (const url of urls) {
    if (release.completed.includes(url)) continue;
    try {
      const page = await archivePage(key, version, url, pages, path, read);
      if (ingestOn) await ingestPage(key, version, page);
      release.completed.push(url);
      saveJson(statePath, state);
    } catch (error) {
      log(`${key} ${version}: ${url}: ${error.message}; will retry`);
      if (!mcp?.running) mcp = null;
    }
  }
  if (urls.length && urls.every((url) => release.completed.includes(url))) {
    const feed = state.releaseFeeds[key];
    feed.pending = feed.pending.filter((item) => item !== release);
    saveJson(statePath, state);
    log(`${key} ${version}: release documentation synced`);
  }
}

async function tick() {
  const state = readJson(statePath, { versions: {}, changes: [] });
  const requests = new Map();
  function read(url) {
    if (!requests.has(url)) requests.set(url, get(url));
    return requests.get(url);
  }
  const { versions, errors } = await fetchVersions(keys, read, state.versions);
  for (const [key, message] of Object.entries(errors))
    log(`${key}: ${message} (kept the previous version)`);
  const now = new Date();
  if (!("releaseBaselineAt" in state))
    state.releaseBaselineAt = state.checkedAt ?? null;
  await Promise.all(
    keys.map(async (key) => {
      try {
        const history = await RELEASE_HISTORY[key](
          read,
          state.versions?.[key]?.version,
        );
        if (!history.length) throw new Error("empty release history");
        const latest = versions[key] ?? history[0];
        queueReleases(state, key, latest, history, STACKS[key].llms);
      } catch (error) {
        log(`${key}: release history unavailable: ${error.message}`);
        if (state.versions?.[key]) versions[key] = state.versions[key];
        else delete versions[key];
      }
    }),
  );
  const changed = changedStacks(state.versions, versions).filter(
    (key) => !errors[key],
  );
  for (const key of changed) {
    const from = state.versions?.[key]?.version ?? null;
    const to = versions[key].version;
    log(`${key}: ${from ?? "(new)"} → ${to}`);
    if (from)
      state.changes = [
        ...(state.changes ?? []),
        { stack: key, from, to, at: now.toISOString() },
      ].slice(-50);
  }
  state.versions = versions;
  state.checkedAt = now.toISOString();
  saveJson(statePath, state);

  if (env.STACK_DOCS_ALWAYS_ON !== "false") {
    const written = installManagedNote(
      {
        name: "stack-versions",
        title: "Current stack versions and live docs",
        body: buildStackNote(versions, {
          checkedAt: now,
          context7: env.CONTEXT7_MCP !== "false",
        }),
      },
      alwaysOnTargets(env, homedir()),
    );
    if (changed.length) log(`version note updated in ${written.join(", ")}`);
  }
  for (const key of keys) {
    for (const release of state.releaseFeeds?.[key]?.pending ?? []) {
      await syncRelease(state, key, release, read);
    }
  }
}

let running = false;
async function safeTick() {
  if (running) return;
  running = true;
  try {
    await tick();
  } catch (error) {
    log(`check failed: ${error.message}`);
    if (once) process.exitCode = 1;
  } finally {
    running = false;
  }
}

log(
  `watching ${keys.join(", ")} every ${intervalMs / 3_600_000} h; release notes to memory ${ingestOn ? "on" : "off"}`,
);
if (once) {
  await safeTick();
  mcp?.stop();
} else {
  void safeTick();
  setInterval(safeTick, intervalMs);
}

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    mcp?.stop();
    process.exit(0);
  });
}
