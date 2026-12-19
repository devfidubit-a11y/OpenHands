/**
 * Knowledge for the agents: ingest data (files, folders, URLs, Telegram
 * uploads) into the shared Qdrant memory, keep each project's docs indexed,
 * store lessons, and query the graphify code graph. Used by the knowledge
 * MCP server, the memory watcher and the Telegram bridge (docs/MEMORY.md).
 *
 * Notes are written through mcp-server-qdrant (`qdrant-store`), so they use
 * the same embeddings and format the agents search with `qdrant-find`.
 * Re-ingesting a source first deletes its old chunks over Qdrant's REST API.
 */

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";

export const CHUNK_CHARS = 1800;
export const CHUNK_OVERLAP = 200;
export const MAX_FILE_BYTES = 2_000_000;
export const MAX_FOLDER_FILES = 300;
export const MAX_URL_BYTES = 3_000_000;

const TEXT_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".txt",
  ".rst",
  ".adoc",
  ".csv",
  ".tsv",
  ".json",
  ".jsonl",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".env.example",
  ".html",
  ".htm",
  ".xml",
  ".sql",
  ".graphql",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".rb",
  ".java",
  ".kt",
  ".swift",
  ".php",
  ".cs",
  ".css",
  ".scss",
  ".sh",
  ".tf",
  ".prisma",
  ".proto",
]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "out",
  "coverage",
  "graphify-out",
  ".venv",
  "venv",
  "__pycache__",
  ".turbo",
  ".cache",
  "vendor",
]);
const SECRET_FILE =
  /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_[a-z0-9]+|credentials.*|secrets?\..*)$/i;

export const sha = (text) =>
  createHash("sha256").update(String(text)).digest("hex").slice(0, 16);

/** True for files ingestion may read: text-like, small, never secrets. */
export function ingestible(path, size = 0) {
  const name = path.toLowerCase();
  if (SECRET_FILE.test(name) && !name.endsWith(".env.example")) return false;
  if (size > MAX_FILE_BYTES) return false;
  if (name.endsWith(".env.example")) return true;
  return (
    TEXT_EXTENSIONS.has(extname(name)) ||
    /(^|\/)(readme|license|changelog|dockerfile|makefile)$/i.test(name)
  );
}

/** Plain text from HTML: no scripts, styles or tags. */
export function htmlToText(html) {
  return String(html ?? "")
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/** Splits text in overlapping chunks, preferring paragraph boundaries. */
export function chunkText(text, size = CHUNK_CHARS, overlap = CHUNK_OVERLAP) {
  const value = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!value) return [];
  if (value.length <= size) return [value];
  const chunks = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + size, value.length);
    if (end < value.length) {
      const window = value.slice(start, end);
      const cut = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf("\n"),
        window.lastIndexOf(". "),
      );
      if (cut > size * 0.5) end = start + cut + 1;
    }
    chunks.push(value.slice(start, end).trim());
    if (end >= value.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks.filter(Boolean);
}

/** Lists the ingestible files of a folder (skips build output and secrets). */
export function listFiles(root, max = MAX_FOLDER_FILES) {
  const files = [];
  const walk = (dir) => {
    if (files.length >= max) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= max) return;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith("."))
          walk(path);
      } else if (entry.isFile()) {
        const size = statSync(path).size;
        if (ingestible(relative(root, path), size)) files.push(path);
      }
    }
  };
  walk(root);
  return files.sort();
}

/** The docs of a repository worth keeping in memory (watcher ingestion). */
export function projectDocs(repo, max = 120) {
  const picks = [];
  for (const name of [
    "README.md",
    "README",
    "AGENTS.md",
    "CLAUDE.md",
    "CONTRIBUTING.md",
    "ARCHITECTURE.md",
    "CHANGELOG.md",
  ]) {
    if (existsSync(join(repo, name))) picks.push(join(repo, name));
  }
  const report = join(repo, "graphify-out", "GRAPH_REPORT.md");
  if (existsSync(report)) picks.push(report);
  for (const dir of ["docs", "doc", "wiki", "adr", ".wiki"]) {
    const path = join(repo, dir);
    if (!existsSync(path)) continue;
    for (const file of listFiles(path, max)) {
      if (/\.(md|mdx|txt|rst|adoc)$/i.test(file)) picks.push(file);
    }
  }
  return [...new Set(picks)].slice(0, max);
}

// ---------------------------------------------------------------------------
// Where a note belongs: chat/topic, workspace and folder
// ---------------------------------------------------------------------------

/**
 * The place a note belongs to, so each topic, workspace and folder keeps its
 * own memory. `scope` is the chat or forum topic ("-100…" or "-100…:7"),
 * `folder` the working folder; `workspace` is its repository root (or the
 * folder itself when it is not a repository).
 */
export function memoryWhere({ scope = null, folder = null } = {}) {
  const dir = folder ? resolve(String(folder)) : null;
  return {
    scope: scope ? String(scope) : null,
    workspace: dir ? (findRepoRoot(dir) ?? dir) : null,
    folder: dir,
  };
}

function scopeFields(where) {
  if (!where) return {};
  const fields = {};
  for (const key of ["scope", "workspace", "folder"])
    if (where[key]) fields[key] = where[key];
  return fields;
}

export const MEMORY_LEVELS = ["tema", "carpeta", "workspace", "todo"];

/**
 * Qdrant filter for a search at one level:
 * - tema: this workspace, and notes of this chat/topic or shared by the
 *   workspace (project docs, notes without a chat);
 * - carpeta: notes of this exact folder;
 * - workspace: everything of this repository;
 * - todo: no filter.
 * Global notes (no workspace: stack docs, data added to the memory service
 * without a project) are shared knowledge, so tema and workspace include
 * them; `{shared: false}` leaves them out (per-workspace counts).
 * Without a workspace there is nothing to separate by, so it's unfiltered.
 */
export function memoryFilter(
  where,
  level = "tema",
  { shared = true, includeStackDocs = false } = {},
) {
  const { scope, workspace, folder } = where ?? {};
  const stackDocs = {
    key: "metadata.type",
    match: { value: "stack-docs" },
  };
  const excludeStackDocs = includeStackDocs ? null : { must_not: [stackDocs] };
  if (level === "todo" || !workspace) return excludeStackDocs;
  if (level === "carpeta" && folder)
    return {
      must: [{ key: "metadata.folder", match: { value: folder } }],
      ...(excludeStackDocs ?? {}),
    };
  const mine = { key: "metadata.workspace", match: { value: workspace } };
  const must = [
    shared
      ? { should: [mine, { is_empty: { key: "metadata.workspace" } }] }
      : mine,
  ];
  if (level === "tema" && scope)
    must.push({
      should: [
        { key: "metadata.scope", match: { value: scope } },
        { is_empty: { key: "metadata.scope" } },
      ],
    });
  return { must, ...(excludeStackDocs ?? {}) };
}

// ---------------------------------------------------------------------------
// Hybrid search: vectors (qdrant-find) + keywords (Qdrant full-text index)
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  (
    "a al algo como con cual cuando de del donde el ella en es esta este esto " +
    "hay la las le lo los mas me mi muy no nos o para pero por que quien se " +
    "ser si sin sobre su sus te tu un una uno y ya " +
    "an and are as at be by can do does for from has have how i if in is it " +
    "its me my not of on or our so that the their them then there these this " +
    "to was we what when where which who why will with you your"
  ).split(" "),
);
const WORD = /[\p{L}\p{N}]+(?:\.\p{N}+)*/gu;

/** Keywords of a query: lowercase words and versions, no stopwords. */
export function searchTokens(query, max = 12) {
  const tokens = [];
  for (const [token] of String(query ?? "")
    .toLowerCase()
    .matchAll(WORD)) {
    if (STOPWORDS.has(token)) continue;
    if (token.length < 2 && !/\d/.test(token)) continue;
    if (!tokens.includes(token)) tokens.push(token);
    if (tokens.length >= max) break;
  }
  return tokens;
}

/**
 * The notes in a qdrant-find result: [{document, metadata}]. It returns one
 * text (a JSON array, or plain lines) with `<entry><content>…</content>
 * <metadata>{…}</metadata></entry>` items.
 */
export function parseFindResult(result) {
  const hits = [];
  const entry =
    /<entry><content>([\s\S]*?)<\/content><metadata>([\s\S]*?)<\/metadata><\/entry>/g;
  for (const item of result?.content ?? []) {
    let parts = [String(item?.text ?? "")];
    try {
      const parsed = JSON.parse(parts[0]);
      if (Array.isArray(parsed)) parts = parsed.map(String);
    } catch {
      // plain text
    }
    for (const part of parts)
      for (const [, document, meta] of part.matchAll(entry)) {
        let metadata = {};
        try {
          metadata = meta ? JSON.parse(meta) : {};
        } catch {
          metadata = {};
        }
        hits.push({ document, metadata });
      }
  }
  return hits;
}

/**
 * Ranks notes by keyword overlap: each query word found counts by how rare
 * it is among the candidates (idf), words in the first line (the title)
 * count half again. Notes without any word are dropped.
 */
export function rankByKeywords(tokens, notes) {
  if (!tokens.length) return [];
  const words = notes.map(
    (note) => new Set(String(note.document).toLowerCase().match(WORD) ?? []),
  );
  const df = Object.fromEntries(
    tokens.map((t) => [t, words.filter((set) => set.has(t)).length]),
  );
  const n = notes.length;
  return notes
    .map((note, index) => {
      const title = new Set(
        String(note.document).split("\n", 1)[0].toLowerCase().match(WORD) ?? [],
      );
      let score = 0;
      for (const token of tokens) {
        if (!words[index].has(token)) continue;
        const idf = Math.log(1 + n / (df[token] || 1));
        score += idf * (title.has(token) ? 1.5 : 1);
      }
      return { ...note, score };
    })
    .filter((note) => note.score > 0)
    .sort((a, b) => b.score - a.score);
}

/** Reciprocal-rank fusion of ranked lists of notes (same document = same note). */
export function fuseRankings(lists, k = 60) {
  const byKey = new Map();
  for (const list of lists)
    list.forEach((note, rank) => {
      const key = sha(note.document);
      const entry = byKey.get(key) ?? { ...note, score: 0 };
      entry.score += 1 / (k + rank + 1);
      byKey.set(key, entry);
    });
  return [...byKey.values()].sort((a, b) => b.score - a.score);
}

/** Search hits as text for agents and chats: numbered, with their source. */
export function formatHits(hits, { maxChars = 900 } = {}) {
  return hits
    .map((hit, index) => {
      const meta = hit.metadata ?? {};
      const body = String(hit.document).trim();
      const where = [
        meta.type,
        meta.workspace ? `workspace ${meta.workspace}` : "global",
      ]
        .filter(Boolean)
        .join(" · ");
      return `${index + 1}. ${body.length > maxChars ? `${body.slice(0, maxChars)}…` : body}\n   — ${meta.source ?? "?"} (${where})`;
    })
    .join("\n\n");
}

/**
 * Notes for one source: [{document, metadata}], one per chunk. The first
 * line of each chunk names the source so search results are self-explaining.
 */
export function buildChunkNotes({
  text,
  source,
  title = "",
  project = null,
  kind = "document",
  tags = [],
  where = null,
}) {
  const chunks = chunkText(text);
  const hash = sha(text);
  return chunks.map((chunk, index) => ({
    document: `[${kind}${project ? ` · ${project}` : ""}] ${title || source}${chunks.length > 1 ? ` (${index + 1}/${chunks.length})` : ""}\n${chunk}`,
    metadata: {
      type: kind,
      source,
      title: title || source,
      project,
      chunk: index + 1,
      chunks: chunks.length,
      hash,
      tags,
      ...scopeFields(where),
      source_kind: "ingest",
      ingested_at: new Date().toISOString(),
    },
  }));
}

/** A lesson learned (feedback, eval failure, decision) as one memory note. */
export function buildLessonNote({
  lesson,
  project = null,
  agent = null,
  origin = "feedback",
  evidence = "",
  where = null,
}) {
  const text = String(lesson ?? "").trim();
  const fields = scopeFields(where);
  return {
    document: `[lesson${project ? ` · ${project}` : ""}] ${text}${evidence ? `\nEvidence: ${String(evidence).slice(0, 400)}` : ""}`,
    metadata: {
      type: "lesson",
      origin,
      project,
      agent,
      ...fields,
      // Per workspace and topic: the same lesson elsewhere is its own note.
      source: `lesson:${sha(`${fields.workspace ?? ""}|${fields.scope ?? ""}|${text}`)}`,
      source_kind: "learning",
      learned_at: new Date().toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// Qdrant
// ---------------------------------------------------------------------------

/** Minimal Qdrant REST client: delete a source's chunks, count, list. */
export class QdrantRest {
  constructor({ url, collection, fetchImpl = fetch }) {
    this.url = String(url ?? "").replace(/\/+$/, "");
    this.collection = collection || "agent-memory";
    this.fetch = fetchImpl;
  }

  async call(method, path, body) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await this.fetch(
          `${this.url}/collections/${encodeURIComponent(this.collection)}${path}`,
          {
            method,
            headers: { "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(5_000),
          },
        );
        if (res.status === 404) return null;
        if (!res.ok) {
          lastError = new Error(`Qdrant ${method} ${path}: HTTP ${res.status}`);
          if (res.status < 500) throw lastError;
        } else {
          return (await res.json())?.result ?? null;
        }
      } catch (error) {
        lastError = error;
        if (attempt === 1) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
    }
    throw lastError ?? new Error(`Qdrant ${method} ${path} failed`);
  }

  deleteSource(source) {
    return this.call("POST", "/points/delete?wait=true", {
      filter: { must: [{ key: "metadata.source", match: { value: source } }] },
    });
  }

  deletePoints(ids) {
    return this.call("POST", "/points/delete?wait=true", { points: ids });
  }

  ensurePayloadIndex(fieldName) {
    return this.call("PUT", "/index?wait=true", {
      field_name: fieldName,
      field_schema: "keyword",
    });
  }

  /** All payload points, following Qdrant's next_page_offset. */
  async scrollAll({ filter = null, limit = 256 } = {}) {
    const points = [];
    let offset = null;
    do {
      const page = await this.scroll({ filter, limit, offset });
      points.push(...page.points);
      offset = page.next;
    } while (offset !== null);
    return points;
  }

  async count(filter = null) {
    const result = await this.call("POST", "/points/count", {
      exact: true,
      ...(filter ? { filter } : {}),
    });
    return result?.count ?? 0;
  }

  /** Counts per metadata.type (conversation-summary, document, lesson…). */
  async countByType(types, filter = null) {
    const counts = {};
    for (const type of types) {
      counts[type] = await this.count({
        ...(filter ?? {}),
        must: [
          ...(filter?.must ?? []),
          { key: "metadata.type", match: { value: type } },
        ],
      }).catch(() => 0);
    }
    return counts;
  }

  /** One page of points (payload only): {points, next}. */
  async scroll({ filter = null, limit = 100, offset = null } = {}) {
    const result = await this.call("POST", "/points/scroll", {
      limit,
      with_payload: true,
      with_vector: false,
      ...(filter ? { filter } : {}),
      ...(offset !== null ? { offset } : {}),
    });
    return {
      points: result?.points ?? [],
      next: result?.next_page_offset ?? null,
    };
  }

  /** Full-text index on the note text, for keyword search (idempotent). */
  ensureTextIndex() {
    return this.call("PUT", "/index?wait=true", {
      field_name: "document",
      field_schema: { type: "text", tokenizer: "word", lowercase: true },
    });
  }

  /** Notes (payload) under `filter` containing any of the keywords. */
  async searchText(tokens, filter = null, limit = 300) {
    if (!tokens.length) return [];
    const should = tokens.map((token) => ({
      key: "document",
      match: { text: token },
    }));
    const { points } = await this.scroll({
      filter: {
        ...(filter ?? {}),
        must: [...(filter?.must ?? []), { should }],
      },
      limit,
    });
    return points.map((point) => ({
      document: point.payload?.document ?? "",
      metadata: point.payload?.metadata ?? {},
    }));
  }

  /** Merges fields into metadata of the given points. */
  setMetadata(ids, fields) {
    return this.call("POST", "/points/payload?wait=true", {
      payload: fields,
      key: "metadata",
      points: ids,
    });
  }
}

/** Creates the payload indexes used by memory filters and deduplication. */
export async function ensureMemoryIndexes(rest) {
  for (const field of [
    "metadata.type",
    "metadata.workspace",
    "metadata.folder",
    "metadata.scope",
    "metadata.source",
    "metadata.turn_id",
    "metadata.conversation_id",
  ]) {
    await rest.ensurePayloadIndex(field).catch(() => null);
  }
}

/**
 * Removes duplicate conversation summaries. The watcher stores one note per
 * finished turn; restarts and older versions could store the same turn more
 * than once. Keep the newest note for each (conversation_id, turn_id), or the
 * newest exact document when the old note has no turn id.
 */
export async function dedupeSummaries(
  rest,
  { dryRun = false, log = () => {}, batchSize = 100 } = {},
) {
  const points = await rest.scrollAll({
    filter: {
      must: [
        { key: "metadata.type", match: { value: "conversation-summary" } },
      ],
    },
  });
  const groups = new Map();
  for (const point of points) {
    const metadata = point.payload?.metadata ?? {};
    const document = String(point.payload?.document ?? "");
    const key = [
      metadata.conversation_id ?? "unknown",
      metadata.turn_id ?? `doc:${sha(document)}`,
    ].join("|");
    const current = groups.get(key);
    if (!current) {
      groups.set(key, [point]);
      continue;
    }
    current.push(point);
  }
  const duplicates = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => {
      const at = Date.parse(a.payload?.metadata?.updated_at ?? "") || 0;
      const bt = Date.parse(b.payload?.metadata?.updated_at ?? "") || 0;
      return bt - at;
    });
    duplicates.push(...group.slice(1).map((point) => point.id));
  }
  for (let index = 0; index < duplicates.length; index += batchSize) {
    const batch = duplicates.slice(index, index + batchSize);
    if (dryRun) {
      log(
        `[memory] dry-run: would delete ${batch.length} duplicate summary note(s)`,
      );
    } else {
      await rest.deletePoints(batch);
      log(`[memory] deleted ${batch.length} duplicate summary note(s)`);
    }
  }
  return {
    scanned: points.length,
    groups: groups.size,
    removed: duplicates.length,
  };
}

/**
 * Stores notes through `store(document, metadata)` (qdrant-store). With a
 * `rest` client, the source's previous chunks are deleted first, so
 * re-ingesting a changed file replaces it instead of piling up.
 */
export async function storeNotes(notes, { store, rest = null }) {
  if (notes.length === 0) return 0;
  const source = notes[0].metadata.source;
  if (rest) await rest.deleteSource(source).catch(() => null);
  let stored = 0;
  for (const note of notes) {
    await store(note.document, note.metadata);
    stored += 1;
  }
  return stored;
}

// ---------------------------------------------------------------------------
// Reading sources
// ---------------------------------------------------------------------------

/** Text of a local file, or null when it can't or mustn't be read. */
export function readSourceFile(path) {
  const stats = statSync(path);
  if (!stats.isFile() || !ingestible(path, stats.size)) return null;
  const raw = readFileSync(path, "utf8");
  if (raw.includes("\u0000")) return null; // binary
  return /\.html?$/i.test(path) ? htmlToText(raw) : raw;
}

/** Only public http(s) URLs: no loopback, link-local or private ranges. */
export function allowedUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "[::1]" ||
    host.startsWith("[fc") ||
    host.startsWith("[fd") ||
    host.startsWith("[fe80")
  )
    return null;
  return url;
}

export async function fetchUrlText(raw, fetchImpl = fetch) {
  const url = allowedUrl(raw);
  if (!url) throw new Error("solo URLs públicas http(s)");
  const res = await fetchImpl(url, {
    redirect: "follow",
    headers: { "User-Agent": "agent-canvas-knowledge/1" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/text|json|xml|html|markdown/i.test(type))
    throw new Error(`tipo no soportado: ${type || "desconocido"}`);
  const body = await res.text();
  if (body.length > MAX_URL_BYTES)
    throw new Error("la página es demasiado grande");
  const title =
    /<title[^>]*>([^<]{1,200})<\/title>/i.exec(body)?.[1]?.trim() ?? url.href;
  return {
    text: /html/i.test(type) ? htmlToText(body) : body,
    title,
    url: url.href,
  };
}

/**
 * Ingests a file, a folder or a URL. Returns {sources, chunks, skipped}.
 * `store(document, metadata)` writes one note; `rest` (optional) replaces
 * previous chunks of the same source.
 */
export async function ingestSource(
  source,
  {
    store,
    rest = null,
    project = null,
    tags = [],
    fetchImpl = fetch,
    allowedRoots = [],
    scope = null,
    folder = null,
  },
) {
  const result = { sources: 0, chunks: 0, skipped: [] };
  const value = String(source ?? "").trim();
  if (/^https?:\/\//i.test(value)) {
    const page = await fetchUrlText(value, fetchImpl);
    const notes = buildChunkNotes({
      text: page.text,
      source: page.url,
      title: page.title,
      project,
      kind: "web",
      tags,
      where: memoryWhere({ scope, folder }),
    });
    result.chunks += await storeNotes(notes, { store, rest });
    result.sources += 1;
    return result;
  }
  const path = resolve(value);
  if (
    allowedRoots.length &&
    !allowedRoots.some((root) => path === root || path.startsWith(`${root}/`))
  ) {
    throw new Error(
      `ruta fuera de las carpetas permitidas (${allowedRoots.join(", ")})`,
    );
  }
  if (!existsSync(path)) throw new Error(`no existe ${value}`);
  const isDir = statSync(path).isDirectory();
  const files = isDir ? listFiles(path) : [path];
  for (const file of files) {
    let text = null;
    try {
      text = readSourceFile(file);
    } catch {
      text = null;
    }
    if (!text?.trim()) {
      result.skipped.push(file);
      continue;
    }
    const notes = buildChunkNotes({
      text,
      source: file,
      title: isDir ? relative(path, file) : basename(file),
      project,
      kind: "document",
      tags,
      // A file belongs to its own folder unless the caller names one.
      where: memoryWhere({ scope, folder: folder ?? dirname(file) }),
    });
    result.chunks += await storeNotes(notes, { store, rest });
    result.sources += 1;
  }
  return result;
}

// ---------------------------------------------------------------------------
// graphify code graph
// ---------------------------------------------------------------------------

/** The nearest folder at or above `path` with a .git or graphify-out. */
export function findRepoRoot(path) {
  let dir = resolve(path);
  if (existsSync(dir) && statSync(dir).isFile()) dir = dirname(dir);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(dir, "graphify-out")) || existsSync(join(dir, ".git")))
      return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function runGraphify(args, cwd, timeoutMs = 180_000) {
  return new Promise((done) => {
    execFile(
      "graphify",
      args,
      {
        cwd,
        timeout: timeoutMs,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, GRAPHIFY_QUERY_LOG_DISABLE: "1" },
      },
      (error, stdout, stderr) =>
        done({ ok: !error, output: `${stdout}${stderr}`.trim() }),
    );
  });
}

/**
 * Keep the useful graph sections when the raw report is huge: cap the long
 * community lists first so God Nodes, connections and cycles survive.
 */
export function compactGraphReport(text, maxChars = 9_000) {
  const source = String(text ?? "");
  const sections = [];
  let current = { title: "", lines: [] };
  for (const line of source.split("\n")) {
    if (line.startsWith("## ")) {
      if (current.title || current.lines.length) sections.push(current);
      current = { title: line, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.title || current.lines.length) sections.push(current);
  const compacted = sections
    .map((section) => {
      if (/Community Hubs/i.test(section.title)) {
        return [
          section.title,
          ...section.lines.slice(0, 14),
          "… (community list capped; use graph_query/graph_explain)",
        ].join("\n");
      }
      if (/^## Communities/i.test(section.title)) {
        return [
          section.title,
          ...section.lines.slice(0, 8),
          "… (communities capped)",
        ].join("\n");
      }
      return [section.title, ...section.lines].join("\n");
    })
    .join("\n")
    .trim();
  return compacted.length > maxChars
    ? `${compacted.slice(0, maxChars)}\n… (recortado; usa graph_explain para un nodo)`
    : compacted;
}

/** GRAPH_REPORT.md of the project (built first when missing). */
export async function graphReport(
  path,
  { maxChars = 9_000, build = true } = {},
) {
  const repo = findRepoRoot(path);
  if (!repo)
    return { ok: false, text: `No encuentro un repositorio en ${path}.` };
  const report = join(repo, "graphify-out", "GRAPH_REPORT.md");
  if (!existsSync(report) && build) {
    if (!existsSync(join(repo, "graphify-out", "graph.json")))
      await runGraphify(["update", repo], repo, 600_000);
    // `update` writes the graph but not necessarily the report; cluster it
    // without an LLM label pass so graph_report works on a fresh workspace.
    await runGraphify(
      ["cluster-only", repo, "--no-label", "--no-viz"],
      repo,
      600_000,
    );
  }
  if (!existsSync(report))
    return {
      ok: false,
      repo,
      text: `No hay grafo en ${repo}; ejecuta graph_update.`,
    };
  const text = readFileSync(report, "utf8");
  return {
    ok: true,
    repo,
    text: compactGraphReport(text, maxChars),
  };
}
