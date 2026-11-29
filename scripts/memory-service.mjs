#!/usr/bin/env node
/**
 * Memory service: the team memory as its own HTTP service, so people, scripts
 * and other apps can add data that every bot and agent then finds in its
 * `memory_search` (docs/MEMORY.md → Memory service).
 *
 * It writes to the same Qdrant collection, with the same embeddings and note
 * format, as the agents' `knowledge` MCP and the Telegram bridge.
 *
 * - REST API (Bearer token): search, notes, files, URLs/paths, lessons,
 *   sources, forget, status.
 * - Inbox folder: a file dropped there is ingested within seconds, an edited
 *   file is re-ingested, a deleted file is forgotten. Files at the top are
 *   global; files in a sub-folder named like a repository (`dracma-web/`)
 *   belong to that workspace.
 *
 * Env:
 *   QDRANT_URL, MEMORY_COLLECTION, MEMORY_EMBEDDING_MODEL, FASTEMBED_CACHE_PATH
 *   MEMORY_API_HOST (127.0.0.1), MEMORY_API_PORT (8765)
 *   MEMORY_API_TOKEN       required; without it one is generated into
 *                          MEMORY_API_TOKEN_FILE (<state dir>/memory-api-token)
 *   MEMORY_INBOX           inbox folder (/memory-inbox); empty turns it off
 *   MEMORY_INBOX_INTERVAL_S  scan interval (20)
 *   MEMORY_SERVICE_STATE   state file (<state dir>/memory-service-state.json)
 *   KNOWLEDGE_ROOTS        folders paths may point into (/projects,/documents,/workspace)
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import {
  buildChunkNotes,
  ingestible,
  listFiles,
  readSourceFile,
  sha,
  storeNotes,
} from "./knowledge-lib.mjs";
import { createMemory, resolvePlace } from "./memory-core.mjs";

const MAX_BODY_BYTES = 20 * 1024 * 1024;
const GLOBAL_DIR = "_global";

// ---------------------------------------------------------------------------
// Inbox
// ---------------------------------------------------------------------------

/**
 * The place of an inbox file from its first folder: none or `_global` →
 * global; a repository or folder name under the roots → that workspace;
 * anything else → global, tagged with the folder name.
 */
export function inboxPlace(inbox, file, roots, repos = null) {
  const [first, ...rest] = relative(inbox, file).split(sep);
  if (rest.length === 0 || first === GLOBAL_DIR)
    return { where: null, tags: [] };
  try {
    const where = resolvePlace({ workspace: first }, { roots, repos });
    return { where, tags: [] };
  } catch {
    return { where: null, tags: [first] };
  }
}

/**
 * One pass over the inbox: stores new and changed files, forgets deleted
 * ones. `state.files` maps a file to the hash of what was stored.
 */
export async function syncInbox(
  inbox,
  { memory, state, roots = [], repos = null, log = () => {} },
) {
  const done = { stored: [], forgotten: [], skipped: [] };
  state.files ??= {};
  const files = existsSync(inbox) ? listFiles(inbox, 5000) : [];
  const seen = new Set(files);
  for (const file of files) {
    let text = null;
    try {
      text = readSourceFile(file);
    } catch {
      text = null;
    }
    if (!text?.trim()) {
      done.skipped.push(file);
      continue;
    }
    const { where, tags } = inboxPlace(inbox, file, roots, repos);
    const hash = sha(`${where?.workspace ?? ""}|${tags.join(",")}|${text}`);
    if (state.files[file] === hash) continue;
    const notes = buildChunkNotes({
      text,
      source: file,
      title: relative(inbox, file),
      kind: "document",
      tags: ["inbox", ...tags],
      where: where ?? { scope: null, workspace: null, folder: null },
    });
    for (const note of notes) note.metadata.source_kind = "inbox";
    await storeNotes(notes, { store: memory.store, rest: memory.rest });
    state.files[file] = hash;
    done.stored.push(file);
    log(
      `[memory] inbox: ${relative(inbox, file)} → ${notes.length} chunk(s)${where?.workspace ? ` (${where.workspace})` : " (global)"}`,
    );
  }
  for (const file of Object.keys(state.files)) {
    if (seen.has(file)) continue;
    await memory.forget(file).catch(() => null);
    delete state.files[file];
    done.forgotten.push(file);
    log(`[memory] inbox: ${relative(inbox, file)} removed → forgotten`);
  }
  return done;
}

/** A safe file name for an upload, or null. */
export function uploadName(raw) {
  const name = basename(String(raw ?? "").trim());
  if (!name || name.startsWith(".") || name.length > 200) return null;
  return /^[\p{L}\p{N} ._()+-]+$/u.test(name) ? name : null;
}

// ---------------------------------------------------------------------------
// HTTP API
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function tokenMatches(given, expected) {
  const a = Buffer.from(String(given ?? ""));
  const b = Buffer.from(String(expected ?? ""));
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

async function readBody(req, max = MAX_BODY_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new HttpError(413, `body over ${max} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const raw = (await readBody(req, 4 * 1024 * 1024)).toString("utf8");
  if (!raw.trim()) return {};
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value))
      return value;
  } catch {
    // fall through
  }
  throw new HttpError(400, "the body must be a JSON object");
}

const tagList = (value) =>
  (Array.isArray(value) ? value : String(value ?? "").split(","))
    .map((tag) => String(tag).trim())
    .filter(Boolean)
    .slice(0, 20);

const placeOf = (input) => ({
  workspace: input.workspace ?? null,
  path: input.path ?? null,
  scope: input.scope ?? null,
});

const hitJson = (hit) => ({
  text: hit.document,
  score: Number(hit.score?.toFixed?.(5) ?? hit.score ?? 0),
  source: hit.metadata?.source ?? null,
  title: hit.metadata?.title ?? null,
  type: hit.metadata?.type ?? null,
  workspace: hit.metadata?.workspace ?? null,
  scope: hit.metadata?.scope ?? null,
  tags: hit.metadata?.tags ?? [],
});

/**
 * The request handler. `inbox` (optional) is where uploads are written, so
 * an uploaded file lives in the inbox like a dropped one; `syncNow()` then
 * ingests it right away.
 */
export function createMemoryApi({
  memory,
  token,
  inbox = null,
  syncNow = async () => ({}),
  log = () => {},
}) {
  const routes = {
    "GET /health": async () => ({ ok: true }),

    "GET /v1/status": async (_req, url) =>
      memory.status(placeOf(Object.fromEntries(url.searchParams))),

    "GET /v1/sources": async (_req, url) => {
      const query = Object.fromEntries(url.searchParams);
      return {
        sources: await memory.sources({
          ...placeOf(query),
          type: query.type || null,
          limit: Math.min(Number(query.limit) || 200, 1000),
        }),
      };
    },

    "POST /v1/search": async (req) => {
      const body = await readJson(req);
      const found = await memory.search({
        query: body.query,
        level: body.level ?? "tema",
        limit: body.limit ?? 8,
        ...placeOf(body),
      });
      return { place: found.place, hits: found.hits.map(hitJson) };
    },

    "POST /v1/notes": async (req) => {
      const body = await readJson(req);
      const result = await memory.addNote({
        text: body.text,
        title: body.title ?? "",
        source: body.source ?? null,
        tags: tagList(body.tags),
        ...placeOf(body),
      });
      return {
        source: result.source,
        chunks: result.chunks,
        workspace: result.where.workspace,
      };
    },

    "POST /v1/ingest": async (req) => {
      const body = await readJson(req);
      return memory.ingest({
        source: body.source ?? body.url ?? body.path,
        tags: tagList(body.tags),
        project: body.project ?? null,
        workspace: body.workspace ?? null,
        // `path` here is the source; the place comes from workspace/folder.
        path: body.folder ?? null,
        scope: body.scope ?? null,
      });
    },

    "POST /v1/files": async (req, url) => {
      if (!inbox)
        throw new HttpError(503, "the inbox is turned off (MEMORY_INBOX)");
      const query = Object.fromEntries(url.searchParams);
      const name = uploadName(query.name);
      if (!name) throw new HttpError(400, "?name= must be a plain file name");
      if (!ingestible(name, 0))
        throw new HttpError(
          415,
          "only text files (md, txt, csv, json, html, code…) are ingested; secrets and binaries are refused",
        );
      let folder = GLOBAL_DIR;
      if (query.workspace) {
        const where = memory.place({ workspace: query.workspace });
        folder = basename(where.workspace);
      }
      const data = await readBody(req);
      if (data.includes(0))
        throw new HttpError(415, "binary content is refused");
      const target = join(inbox, folder, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
      const result = await syncNow();
      return {
        file: relative(inbox, target),
        // Stored now, or already stored unchanged; false only when skipped.
        ingested: !(result.skipped ?? []).includes(target),
      };
    },

    "POST /v1/lessons": async (req) => {
      const body = await readJson(req);
      return memory.learn({
        lesson: body.lesson,
        evidence: body.evidence ?? "",
        ...placeOf(body),
      });
    },

    "DELETE /v1/sources": async (req, url) => {
      const source =
        url.searchParams.get("source") ?? (await readJson(req)).source;
      if (inbox && source && resolve(source).startsWith(`${resolve(inbox)}/`))
        throw new HttpError(
          409,
          "that source is an inbox file: delete the file from the inbox instead",
        );
      return memory.forget(source);
    },
  };

  return async (req, res) => {
    const url = new URL(req.url ?? "/", "http://memory");
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify(body));
    };
    const route =
      routes[`${req.method} ${url.pathname.replace(/\/+$/, "") || "/"}`];
    if (!route) return send(404, { error: "not found" });
    if (url.pathname !== "/health") {
      const header = String(req.headers.authorization ?? "");
      const given = header.startsWith("Bearer ")
        ? header.slice(7).trim()
        : req.headers["x-memory-token"];
      if (!tokenMatches(given, token))
        return send(401, { error: "unauthorized" });
    }
    try {
      send(200, await route(req, url));
    } catch (error) {
      const status =
        error.status ??
        (/empty|must be|no encuentro|no existe|fuera de|refused|not allowed/i.test(
          error.message,
        )
          ? 400
          : 500);
      if (status >= 500)
        log(`[memory] ${req.method} ${url.pathname}: ${error.message}`);
      send(status, { error: error.message });
    }
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function loadToken(env, stateDir, log) {
  if (env.MEMORY_API_TOKEN?.trim()) return env.MEMORY_API_TOKEN.trim();
  const file = env.MEMORY_API_TOKEN_FILE || join(stateDir, "memory-api-token");
  if (existsSync(file)) {
    const saved = readFileSync(file, "utf8").trim();
    if (saved) return saved;
  }
  const token = randomBytes(24).toString("base64url");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  log(`[memory] MEMORY_API_TOKEN not set; generated one in ${file}`);
  return token;
}

function loadState(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

export async function main(env = process.env, log = console.log) {
  const stateDir = env.MEMORY_STATE_DIR || "/data";
  mkdirSync(stateDir, { recursive: true });
  const statePath =
    env.MEMORY_SERVICE_STATE || join(stateDir, "memory-service-state.json");
  const state = loadState(statePath);
  const token = loadToken(env, stateDir, log);
  const memory = createMemory(env, { log });
  const inbox =
    env.MEMORY_INBOX === ""
      ? null
      : resolve(env.MEMORY_INBOX || "/memory-inbox");
  if (inbox) mkdirSync(join(inbox, GLOBAL_DIR), { recursive: true });

  let running = Promise.resolve({});
  const syncNow = () => {
    running = running
      .catch(() => ({}))
      .then(async () => {
        const result = await syncInbox(inbox, {
          memory,
          state,
          roots: memory.roots,
          log,
        });
        if (result.stored.length || result.forgotten.length)
          writeFileSync(statePath, JSON.stringify(state, null, 2));
        return result;
      });
    return running;
  };

  const port = Number(env.MEMORY_API_PORT || 8765);
  const host = env.MEMORY_API_HOST || "127.0.0.1";
  const server = createServer(
    createMemoryApi({ memory, token, inbox, syncNow, log }),
  );
  await new Promise((done) => server.listen(port, host, done));
  log(`[memory] service on http://${host}:${port} (inbox: ${inbox ?? "off"})`);

  // Load the embedding model now, so the first request isn't the slow one.
  memory
    .search({ query: "warm up", level: "todo", limit: 1 })
    .then(() => log("[memory] embeddings ready"))
    .catch((error) => log(`[memory] warm-up: ${error.message}`));

  if (inbox) {
    const every = Math.max(5, Number(env.MEMORY_INBOX_INTERVAL_S || 20)) * 1000;
    const tick = () =>
      syncNow().catch((error) => log(`[memory] inbox: ${error.message}`));
    tick();
    setInterval(tick, every).unref();
  }
  const stop = () => {
    memory.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  return server;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(`[memory] ${error.message}`);
    process.exit(1);
  });
}
