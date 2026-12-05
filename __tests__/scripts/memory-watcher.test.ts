// @ts-nocheck -- tests a plain-JS script: allowJs infers `= null` defaults as type null.
import { EventEmitter } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";

import {
  buildConversationNote,
  completedTurns,
  findGitRepos,
  inferWhere,
  keepGraphifyLocal,
  McpStdioClient,
  needsSummary,
  snapshotRepoFiles,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/memory-watcher-lib.mjs";

const conversation = {
  id: "c-1",
  title: "Add health endpoint",
  execution_status: "finished",
  updated_at: "2026-11-21T10:00:00Z",
  workspace: { working_dir: "/projects/c1" },
  tags: { acpserver: "claude-code" },
};

describe("needsSummary", () => {
  it("summarizes finished turns that changed since the last note", () => {
    expect(needsSummary(conversation, undefined)).toBe(true);
    expect(
      needsSummary(conversation, { updatedAt: conversation.updated_at }),
    ).toBe(false);
    expect(needsSummary(conversation, { updatedAt: "older" })).toBe(true);
  });

  it("checks running conversations for earlier turns that completed between polls", () => {
    expect(
      needsSummary({ ...conversation, execution_status: "running" }, undefined),
    ).toBe(true);
  });
});

describe("completedTurns", () => {
  it("matches each finished response to its own prompt and skips the active turn", () => {
    const message = (source, text) => ({
      kind: "MessageEvent",
      source,
      llm_message: { content: [{ text }] },
    });
    const finish = (id) => ({
      id,
      timestamp: "2026-12-04T15:00:00Z",
      kind: "ConversationStateUpdateEvent",
      key: "execution_status",
      value: "finished",
    });

    const turns = completedTurns([
      message("user", "first"),
      message("agent", "working"),
      { kind: "ActionEvent", tool_name: "finish", action: { message: "done" } },
      finish("finish-1"),
      message("user", "second"),
      message("agent", "done"),
      finish("finish-2"),
      message("user", "third"),
      message("agent", "working"),
    ]);
    expect(turns).toMatchObject([
      { id: "finish-1", prompt: "first", response: "done" },
      { id: "finish-2", prompt: "second", response: "done" },
    ]);
  });
});

describe("buildConversationNote", () => {
  it("keeps the note short and tagged for search", () => {
    const note = buildConversationNote({
      conversation,
      firstUserText: "Please   add a /health endpoint",
      finalResponse: "x".repeat(5000),
    });

    expect(note.information).toContain(
      "Conversation summary: Add health endpoint",
    );
    expect(note.information).toContain("Task: Please add a /health endpoint");
    expect(note.information).toContain("Working directory: /projects/c1");
    expect(note.information.length).toBeLessThan(2400);
    expect(note.metadata).toEqual({
      type: "conversation-summary",
      source: "auto",
      conversation_id: "c-1",
      agent: "claude-code",
      working_dir: "/projects/c1",
      folder: "/projects/c1",
      workspace: "/projects/c1",
      updated_at: conversation.updated_at,
    });
  });

  it("keeps a Telegram conversation in its chat topic", () => {
    const note = buildConversationNote({
      conversation: {
        ...conversation,
        tags: { telegramchat: "-1004309547955:7" },
      },
      firstUserText: "hola",
      finalResponse: "listo",
    });
    expect(note.metadata.scope).toBe("-1004309547955:7");
  });
});

describe("inferWhere", () => {
  it("places old notes by working dir, source path or project", () => {
    const repos = ["/documents/dracma-web"];
    expect(inferWhere({ working_dir: "/nowhere/x" }, repos)).toEqual({
      workspace: "/nowhere/x",
      folder: "/nowhere/x",
    });
    expect(
      inferWhere(
        { type: "lesson", project: "dracma-web", source: "lesson:abc" },
        repos,
      ),
    ).toEqual({
      workspace: "/documents/dracma-web",
      folder: "/documents/dracma-web",
    });
    expect(inferWhere({ type: "lesson", source: "lesson:abc" }, repos)).toBe(
      null,
    );
  });
});

describe("findGitRepos", () => {
  let root: string;
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("finds repos within the depth and skips dependency folders", () => {
    root = mkdtempSync(join(tmpdir(), "repos-"));
    for (const dir of [
      "a/.git",
      "group/b/.git",
      "group/b/nested/.git",
      "node_modules/pkg/.git",
      "x/y/z/too-deep/.git",
    ]) {
      mkdirSync(join(root, dir), { recursive: true });
    }

    expect(findGitRepos(root, 3).sort()).toEqual(
      [join(root, "a"), join(root, "group/b")].sort(),
    );
  });
});

describe("McpStdioClient", () => {
  it("initializes and calls a tool over newline-delimited JSON-RPC", async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const proc = Object.assign(new EventEmitter(), {
      stdin,
      stdout,
      stderr: new PassThrough(),
      kill: () => {},
    });
    const received: { method: string; params?: unknown }[] = [];
    stdin.on("data", (buf) => {
      for (const line of String(buf).split("\n").filter(Boolean)) {
        const msg = JSON.parse(line);
        received.push(msg);
        if (msg.id != null) {
          const result =
            msg.method === "tools/call"
              ? { content: [{ type: "text", text: "stored" }] }
              : { protocolVersion: "2024-11-05" };
          stdout.write(
            `${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })}\n`,
          );
        }
      }
    });
    const client = new McpStdioClient({
      command: "mcp-server-qdrant",
      spawnImpl: () => proc,
    });

    await client.start();
    const result = await client.callTool("qdrant-store", {
      information: "note",
    });

    expect(result.content[0].text).toBe("stored");
    expect(received.map((m) => m.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/call",
    ]);
    expect(received[2].params).toEqual({
      name: "qdrant-store",
      arguments: { information: "note" },
    });
  });
});

describe("keepGraphifyLocal", () => {
  let repo: string;
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  const read = (path: string) => readFileSync(join(repo, path), "utf-8");

  it("moves graphify's attributes into .git/info and keeps the repo clean", () => {
    repo = mkdtempSync(join(tmpdir(), "repo-"));
    mkdirSync(join(repo, ".git/info"), { recursive: true });
    writeFileSync(join(repo, ".gitattributes"), "*.png binary\n");
    const before = snapshotRepoFiles(repo);
    // what `graphify hook install` does
    writeFileSync(
      join(repo, ".gitattributes"),
      "*.png binary\ngraphify-out/graph.json merge=graphify\n",
    );

    keepGraphifyLocal(repo, before);
    keepGraphifyLocal(repo, before); // idempotent

    expect(read(".gitattributes")).toBe("*.png binary\n");
    expect(read(".git/info/attributes")).toBe(
      "graphify-out/graph.json merge=graphify\n",
    );
    expect(read(".git/info/exclude")).toBe("graphify-out/\n");
  });

  it("removes a .gitattributes that graphify created", () => {
    repo = mkdtempSync(join(tmpdir(), "repo-"));
    mkdirSync(join(repo, ".git"), { recursive: true });
    const before = snapshotRepoFiles(repo);
    writeFileSync(
      join(repo, ".gitattributes"),
      "graphify-out/graph.json merge=graphify\n",
    );

    keepGraphifyLocal(repo, before);

    expect(() => read(".gitattributes")).toThrow();
    expect(read(".git/info/attributes")).toContain("merge=graphify");
  });
});

describe("conversation notes per project", () => {
  it("prefixes and tags the note with the conversation's project", () => {
    const note = buildConversationNote({
      conversation: {
        id: "c1",
        execution_status: "finished",
        updated_at: "now",
        tags: { project: "dracma-web" },
      },
      firstUserText: "fix login",
      finalResponse: "done",
    });
    expect(
      note.information.startsWith("[dracma-web] Conversation summary"),
    ).toBe(true);
    expect(note.metadata.project).toBe("dracma-web");
  });
});
