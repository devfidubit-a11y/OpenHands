// @ts-nocheck -- tests a plain-JS script: allowJs infers `= null` defaults as type null.
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  formatHits,
  fuseRankings,
  parseFindResult,
  rankByKeywords,
  searchTokens,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/knowledge-lib.mjs";
import {
  createMemory,
  resolvePlace,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/memory-core.mjs";
import {
  createMemoryApi,
  inboxPlace,
  syncInbox,
  uploadName,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/memory-service.mjs";

const dirs: string[] = [];
const tmp = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const entry = (document: string, metadata: object) =>
  `<entry><content>${document}</content><metadata>${JSON.stringify(metadata)}</metadata></entry>`;

describe("hybrid search helpers", () => {
  it("keeps keywords and versions, drops stopwords", () => {
    expect(
      searchTokens("¿Qué hay de nuevo en Go 1.27 y en la release?"),
    ).toEqual(["qué", "nuevo", "go", "1.27", "release"]);
    expect(searchTokens("the a of")).toEqual([]);
  });

  it("parses qdrant-find output (JSON array or plain)", () => {
    const text = JSON.stringify([
      "Results for the query 'x'",
      entry("[doc] A", { source: "a", type: "document" }),
      entry("[doc] B", { source: "b" }),
    ]);
    expect(parseFindResult({ content: [{ type: "text", text }] })).toEqual([
      { document: "[doc] A", metadata: { source: "a", type: "document" } },
      { document: "[doc] B", metadata: { source: "b" } },
    ]);
    expect(
      parseFindResult({
        content: [{ type: "text", text: "No information found" }],
      }),
    ).toEqual([]);
  });

  it("ranks rare words and titles higher, then fuses rankings", () => {
    const notes = [
      {
        document: "[stack-docs] Flutter release notes\nrelease notes",
        metadata: {},
      },
      {
        document: "[stack-docs] Go 1.27 Release Notes\nGo release",
        metadata: {},
      },
      { document: "unrelated", metadata: {} },
    ];
    const ranked = rankByKeywords(["release", "notes", "go"], notes);
    expect(ranked.map((n) => n.document.split("\n")[0])).toEqual([
      "[stack-docs] Go 1.27 Release Notes",
      "[stack-docs] Flutter release notes",
    ]);
    // Found by both searches beats found by one: vectors had "unrelated"
    // first, but only Go is in both lists.
    const fused = fuseRankings([[notes[2], notes[1]], ranked]);
    expect(fused[0].document).toContain("Go 1.27");
    expect(formatHits(fused.slice(0, 1))).toMatch(/^1\. \[stack-docs\] Go/);
  });
});

describe("memory core", () => {
  it("resolves a workspace by path, by name or as global", () => {
    const root = tmp("mem-root-");
    mkdirSync(join(root, "app/.git"), { recursive: true });
    mkdirSync(join(root, "group/lib/.git"), { recursive: true });
    const roots = [root];
    expect(resolvePlace({ workspace: "app" }, { roots }).workspace).toBe(
      join(root, "app"),
    );
    expect(resolvePlace({ workspace: "lib" }, { roots }).workspace).toBe(
      join(root, "group/lib"),
    );
    expect(resolvePlace({ path: join(root, "app") }, { roots }).workspace).toBe(
      join(root, "app"),
    );
    expect(resolvePlace({}, { roots })).toEqual({
      scope: null,
      workspace: null,
      folder: null,
    });
    expect(() => resolvePlace({ workspace: "nope" }, { roots })).toThrow(
      /no encuentro/,
    );
    expect(() => resolvePlace({ workspace: "../etc" }, { roots })).toThrow();
  });

  it("searches semantically and by keyword, and stores global notes", async () => {
    const calls: unknown[] = [];
    const qdrant = {
      running: true,
      callTool: async (name: string, args: Record<string, unknown>) => {
        calls.push([name, args]);
        if (name === "qdrant-find")
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify([
                  "Results",
                  entry("[stack-docs] Flutter release notes", { source: "f" }),
                ]),
              },
            ],
          };
        return { content: [] };
      },
    };
    const rest = {
      ensureTextIndex: async () => null,
      searchText: async () => [
        {
          document: "[stack-docs] Go 1.27 Release Notes",
          metadata: { source: "g" },
        },
      ],
      deleteSource: async () => null,
    };
    const memory = createMemory({ QDRANT_URL: "http://q" }, { qdrant, rest });
    const found = await memory.search({
      query: "Go release notes",
      level: "todo",
    });
    expect(found.hits.map((h) => h.metadata.source).sort()).toEqual(["f", "g"]);
    expect(found.place).toBe("toda la memoria");

    const note = await memory.addNote({
      text: "Deploys run on Fridays.",
      tags: ["ops"],
    });
    expect(note.where.workspace).toBeNull();
    const [, stored] = calls.find(([name]) => name === "qdrant-store");
    expect(stored.metadata).toMatchObject({
      type: "note",
      source_kind: "api",
      tags: ["ops"],
    });
    expect(stored.metadata.workspace).toBeUndefined();
    await expect(memory.search({ query: " " })).rejects.toThrow("empty");
  });
});

describe("memory service inbox", () => {
  it("places files by their first folder", () => {
    const root = tmp("mem-root-");
    mkdirSync(join(root, "app/.git"), { recursive: true });
    const inbox = "/inbox";
    expect(inboxPlace(inbox, "/inbox/a.md", [root]).where).toBeNull();
    expect(inboxPlace(inbox, "/inbox/_global/a.md", [root]).where).toBeNull();
    expect(inboxPlace(inbox, "/inbox/app/a.md", [root]).where.workspace).toBe(
      join(root, "app"),
    );
    expect(inboxPlace(inbox, "/inbox/ventas/a.md", [root])).toEqual({
      where: null,
      tags: ["ventas"],
    });
  });

  it("stores new and changed files once and forgets deleted ones", async () => {
    const inbox = tmp("mem-inbox-");
    writeFileSync(join(inbox, "faq.md"), "# FAQ\nPrices are in USD.");
    writeFileSync(join(inbox, ".env"), "SECRET=1");
    const stored: Array<[string, Record<string, unknown>]> = [];
    const forgotten: string[] = [];
    const memory = {
      store: async (doc: string, meta: Record<string, unknown>) =>
        stored.push([doc, meta]),
      rest: { deleteSource: async () => null },
      forget: async (source: string) => forgotten.push(source),
    };
    const state = {};
    let done = await syncInbox(inbox, { memory, state });
    expect(done.stored).toEqual([join(inbox, "faq.md")]);
    expect(stored[0][1]).toMatchObject({
      type: "document",
      source_kind: "inbox",
      tags: ["inbox"],
    });
    done = await syncInbox(inbox, { memory, state });
    expect(done.stored).toEqual([]); // unchanged
    writeFileSync(join(inbox, "faq.md"), "# FAQ\nPrices are in EUR.");
    done = await syncInbox(inbox, { memory, state });
    expect(done.stored).toHaveLength(1);
    unlinkSync(join(inbox, "faq.md"));
    done = await syncInbox(inbox, { memory, state });
    expect(forgotten).toEqual([join(inbox, "faq.md")]);
    expect(state.files).toEqual({});
  });

  it("accepts only plain upload names", () => {
    expect(uploadName("informe Q3.md")).toBe("informe Q3.md");
    expect(uploadName("../../etc/passwd")).toBe("passwd");
    expect(uploadName(".env")).toBeNull();
    expect(uploadName("a;rm -rf.md")).toBeNull();
  });
});

describe("memory service API", () => {
  async function serve(handler) {
    const server = createServer(handler);
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const base = `http://127.0.0.1:${server.address().port}`;
    return { base, close: () => server.close() };
  }

  it("requires the token, searches, adds notes and uploads into the inbox", async () => {
    const inbox = tmp("mem-inbox-");
    const seen: unknown[] = [];
    const memory = {
      place: () => ({ workspace: "/projects/app" }),
      search: async (input) => {
        seen.push(["search", input]);
        return {
          place: "toda la memoria",
          hits: [
            {
              document: "[note] hi",
              score: 0.03,
              metadata: { source: "s", type: "note" },
            },
          ],
        };
      },
      addNote: async (input) => {
        seen.push(["note", input]);
        return { source: "note:1", chunks: 1, where: { workspace: null } };
      },
      forget: async (source) => ({ source, deleted: 2 }),
    };
    let synced = 0;
    const api = await serve(
      createMemoryApi({
        memory,
        token: "secret-token",
        inbox,
        syncNow: async () => {
          synced += 1;
          return { stored: [], skipped: [] }; // unchanged file: still ingested
        },
      }),
    );
    const call = (path, init = {}, token = "secret-token") =>
      fetch(`${api.base}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      });
    try {
      expect((await fetch(`${api.base}/health`)).status).toBe(200);
      expect((await call("/v1/status", {}, "wrong")).status).toBe(401);

      const search = await call("/v1/search", {
        method: "POST",
        body: JSON.stringify({ query: "hi", level: "todo" }),
      });
      expect(await search.json()).toMatchObject({
        hits: [{ text: "[note] hi", source: "s", type: "note" }],
      });

      const note = await call("/v1/notes", {
        method: "POST",
        body: JSON.stringify({
          text: "Deploys on Fridays",
          tags: "ops, release",
        }),
      });
      expect(await note.json()).toEqual({
        source: "note:1",
        chunks: 1,
        workspace: null,
      });
      expect(seen[1][1].tags).toEqual(["ops", "release"]);

      const upload = await call("/v1/files?name=notes.md&workspace=app", {
        method: "POST",
        body: "# Notes",
      });
      expect(await upload.json()).toEqual({
        file: "app/notes.md",
        ingested: true,
      });
      expect(synced).toBe(1);
      expect(
        (await call("/v1/files?name=.env", { method: "POST", body: "x" }))
          .status,
      ).toBe(400);
      expect(
        (await call("/v1/files?name=x.png", { method: "POST", body: "x" }))
          .status,
      ).toBe(415);

      const inboxDelete = await call(
        `/v1/sources?source=${encodeURIComponent(join(inbox, "app/notes.md"))}`,
        { method: "DELETE" },
      );
      expect(inboxDelete.status).toBe(409);
      const del = await call("/v1/sources?source=note:1", { method: "DELETE" });
      expect(await del.json()).toEqual({ source: "note:1", deleted: 2 });

      const bad = await call("/v1/search", { method: "POST", body: "[1]" });
      expect(bad.status).toBe(400);
      expect((await call("/v1/nope")).status).toBe(404);
    } finally {
      api.close();
    }
  });
});
