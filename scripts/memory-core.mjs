/**
 * The team memory as one object, shared by the `knowledge` MCP server (the
 * agents), the Telegram bridge and the memory service, so all of them read
 * and write the same notes the same way (docs/MEMORY.md).
 *
 * - search: hybrid. Semantic candidates from qdrant-find (FastEmbed) and
 *   keyword candidates from Qdrant's full-text index, fused by rank. Short
 *   or exact queries ("Go 1.27", an error code) no longer lose to whatever
 *   has the most chunks.
 * - addNote / ingest / learn: notes carry their place (scope, workspace,
 *   folder); without a place they are global and every search sees them.
 * - status / sources / forget: what the memory holds, and removing a source.
 */

import { existsSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";

import {
  MEMORY_LEVELS,
  QdrantRest,
  buildChunkNotes,
  buildLessonNote,
  fuseRankings,
  ingestSource,
  memoryFilter,
  memoryWhere,
  parseFindResult,
  rankByKeywords,
  searchTokens,
  sha,
  storeNotes,
} from "./knowledge-lib.mjs";
import { McpStdioClient, findGitRepos } from "./memory-watcher-lib.mjs";
import { buildMemoryMcpServer } from "./register-memory-mcp.mjs";

export const NOTE_TYPES = [
  "conversation-summary",
  "project-doc",
  "document",
  "web",
  "note",
  "lesson",
  "stack-docs",
];

/** Semantic candidates per search, re-ranked with the keyword ones. */
const VECTOR_CANDIDATES = 30;

export function knowledgeRoots(env) {
  return (env.KNOWLEDGE_ROOTS || "/projects,/documents,/workspace")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * The place for `{workspace, path, scope}`:
 * - path: that folder (its repository is the workspace);
 * - workspace: an absolute folder, or the name of a repository or folder
 *   under the roots (`dracma-web`);
 * - neither: global.
 */
export function resolvePlace(
  { workspace = null, path = null, scope = null } = {},
  { roots = [], repos = null } = {},
) {
  if (path) return memoryWhere({ scope, folder: path });
  const name = String(workspace ?? "").trim();
  if (!name) return memoryWhere({ scope });
  if (isAbsolute(name)) return memoryWhere({ scope, folder: name });
  for (const root of roots) {
    const direct = resolve(root, name);
    if (
      direct.startsWith(`${resolve(root)}/`) &&
      existsSync(direct) &&
      statSync(direct).isDirectory()
    )
      return memoryWhere({ scope, folder: direct });
  }
  const found = (repos ?? roots.flatMap((root) => findGitRepos(root, 3))).find(
    (repo) => basename(repo) === name,
  );
  if (!found) throw new Error(`no encuentro el workspace "${name}"`);
  return memoryWhere({ scope, folder: found });
}

export function describePlace(where, level) {
  if (level === "todo" || !where.workspace) return "toda la memoria";
  if (level === "carpeta") return where.folder;
  return `${where.workspace}${level === "tema" && where.scope ? ` · tema ${where.scope}` : ""}`;
}

/** Prefer two hits per source, then fill with the rest, preserving rank. */
export function diversifyBySource(hits, maxPerSource = 2) {
  const counts = new Map();
  const primary = [];
  const deferred = [];
  for (const hit of Array.isArray(hits) ? hits : []) {
    const source = String(
      hit?.metadata?.source ?? hit?.metadata?.conversation_id ?? "",
    );
    const count = source ? (counts.get(source) ?? 0) : 0;
    if (!source || count < maxPerSource) {
      primary.push(hit);
      if (source) counts.set(source, count + 1);
    } else {
      deferred.push(hit);
    }
  }
  return [...primary, ...deferred];
}

export function createMemory(
  env = process.env,
  { qdrant = null, rest = null, log = () => {} } = {},
) {
  let client = qdrant;
  const tools = async () => {
    if (!env.QDRANT_URL)
      throw new Error("la memoria (QDRANT_URL) no está configurada");
    if (client && client.running !== false) return client;
    const server = buildMemoryMcpServer(env, {
      searchLimit: VECTOR_CANDIDATES,
    });
    client = new McpStdioClient({ command: server.command, env: server.env });
    await client.start();
    return client;
  };
  const restClient =
    rest ??
    (env.QDRANT_URL
      ? new QdrantRest({
          url: env.QDRANT_URL,
          collection: env.MEMORY_COLLECTION || "agent-memory",
        })
      : null);
  const roots = knowledgeRoots(env);
  let indexed = null;
  const textIndex = () => {
    indexed ??= restClient
      ? restClient.ensureTextIndex().catch((error) => {
          indexed = null; // retry on the next search
          log(`[memory] full-text index: ${error.message}`);
        })
      : Promise.resolve();
    return indexed;
  };
  const store = async (information, metadata) =>
    (await tools()).callTool("qdrant-store", { information, metadata });
  const place = (input) => resolvePlace(input, { roots });

  return {
    roots,
    rest: restClient,
    tools,
    store,
    place,

    /** {where, place, hits: [{document, metadata, score}]} */
    async search({
      query,
      level = "tema",
      limit = 3,
      where = null,
      includeStackDocs = false,
      ...placeInput
    }) {
      const text = String(query ?? "").trim();
      if (!text) throw new Error("query is empty");
      if (!MEMORY_LEVELS.includes(level))
        throw new Error(`level must be one of ${MEMORY_LEVELS.join(", ")}`);
      const at = where ?? place(placeInput);
      const filter = memoryFilter(at, level, { includeStackDocs });
      const semantic = (async () =>
        parseFindResult(
          await (
            await tools()
          ).callTool("qdrant-find", {
            query: text,
            ...(filter ? { query_filter: filter } : {}),
          }),
        ))();
      const keywords = (async () => {
        if (!restClient) return [];
        await textIndex();
        const tokens = searchTokens(text);
        return rankByKeywords(
          tokens,
          await restClient.searchText(tokens, filter),
        ).slice(0, VECTOR_CANDIDATES);
      })().catch((error) => {
        log(`[memory] keyword search: ${error.message}`);
        return [];
      });
      const [vector, lexical] = await Promise.all([semantic, keywords]);
      const hits = diversifyBySource(fuseRankings([vector, lexical])).slice(
        0,
        Math.max(1, Math.min(Number(limit) || 3, 30)),
      );
      return { where: at, place: describePlace(at, level), hits };
    },

    /** Free text as a note (re-adding the same `source` replaces it). */
    async addNote({
      text,
      title = "",
      source = null,
      tags = [],
      kind = "note",
      origin = "api",
      ...placeInput
    }) {
      const body = String(text ?? "").trim();
      if (!body) throw new Error("text is empty");
      const where = placeInput.where ?? place(placeInput);
      const id =
        source || `note:${sha(`${where.workspace ?? ""}|${title}|${body}`)}`;
      const notes = buildChunkNotes({
        text: body,
        source: id,
        title: title || body.split("\n", 1)[0].slice(0, 80),
        kind,
        tags,
        where,
      });
      for (const note of notes) note.metadata.source_kind = origin;
      const chunks = await storeNotes(notes, { store, rest: restClient });
      return { source: id, chunks, where };
    },

    /** A file, folder (under the roots) or public URL. */
    async ingest({ source, tags = [], project = null, ...placeInput }) {
      const value = String(source ?? "").trim();
      if (!value) throw new Error("source is empty");
      const where = place(placeInput);
      return ingestSource(value, {
        store,
        rest: restClient,
        project,
        tags,
        scope: where.scope,
        folder: where.folder,
        allowedRoots: /^https?:/i.test(value) ? [] : roots,
      });
    },

    async learn({ lesson, evidence = "", origin = "api", ...placeInput }) {
      if (!String(lesson ?? "").trim()) throw new Error("lesson is empty");
      const note = buildLessonNote({
        lesson,
        evidence,
        origin,
        where: placeInput.where ?? place(placeInput),
      });
      await storeNotes([note], { store, rest: restClient });
      return { source: note.metadata.source };
    },

    /** {total, counts} for one workspace (its own notes) or everything. */
    async status(placeInput = {}) {
      if (!restClient)
        throw new Error("la memoria (QDRANT_URL) no está configurada");
      const where = place(placeInput);
      const filter = where.workspace
        ? memoryFilter(where, "workspace", { shared: false })
        : null;
      return {
        workspace: where.workspace,
        total: await restClient.count(filter),
        counts: await restClient.countByType(NOTE_TYPES, filter),
      };
    },

    /** The sources stored (one row per file, URL or note), newest first. */
    async sources({ type = null, limit = 200, ...placeInput } = {}) {
      if (!restClient)
        throw new Error("la memoria (QDRANT_URL) no está configurada");
      const where = place(placeInput);
      const must = [];
      if (where.workspace)
        must.push(...memoryFilter(where, "workspace", { shared: false }).must);
      if (type) must.push({ key: "metadata.type", match: { value: type } });
      const rows = new Map();
      let offset = null;
      let scanned = 0;
      do {
        const page = await restClient.scroll({
          filter: must.length ? { must } : null,
          limit: 256,
          offset,
        });
        for (const point of page.points) {
          const meta = point.payload?.metadata ?? {};
          const key = meta.source ?? "?";
          const row = rows.get(key) ?? {
            source: key,
            title: meta.title ?? key,
            type: meta.type ?? null,
            workspace: meta.workspace ?? null,
            scope: meta.scope ?? null,
            tags: meta.tags ?? [],
            chunks: 0,
            at:
              meta.ingested_at ?? meta.learned_at ?? meta.summarized_at ?? null,
          };
          row.chunks += 1;
          rows.set(key, row);
        }
        scanned += page.points.length;
        offset = page.next;
      } while (offset !== null && offset !== undefined && scanned < 20_000);
      return [...rows.values()]
        .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")))
        .slice(0, limit);
    },

    async forget(source) {
      if (!restClient)
        throw new Error("la memoria (QDRANT_URL) no está configurada");
      if (!String(source ?? "").trim()) throw new Error("source is empty");
      const before = await restClient.count({
        must: [{ key: "metadata.source", match: { value: String(source) } }],
      });
      await restClient.deleteSource(String(source));
      return { source, deleted: before };
    },

    close() {
      client?.stop?.();
      client = null;
    },
  };
}
