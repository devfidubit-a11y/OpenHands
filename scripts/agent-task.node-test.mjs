import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const script = new URL("./agent-task.mjs", import.meta.url).pathname;

function run(board, ...args) {
  return execFileSync(process.execPath, [script, "--board", board, ...args], {
    encoding: "utf8",
  }).trim();
}

test("task board supports hierarchy, assignment and evidence", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-task-"));
  const board = path.join(dir, "tasks.json");

  const parent = JSON.parse(run(board, "add", "--title", "Root", "--owner", "engineering-director", "--priority", "P1", "--json"));
  assert.equal(parent.id, "T-0001");

  const child = JSON.parse(run(board, "add", "--title", "UI", "--parent", parent.id, "--owner", "design-ui-senior", "--priority", "P0", "--json"));
  assert.equal(child.id, "T-0002");
  assert.equal(child.parent, parent.id);

  const claimed = JSON.parse(run(board, "claim", child.id, "--owner", "design-ui-senior", "--json"));
  assert.equal(claimed.status, "in_progress");

  const done = JSON.parse(run(board, "done", child.id, "--evidence", "screenshot checked", "--json"));
  assert.equal(done.status, "done");
  assert.equal(done.evidence, "screenshot checked");

  const tree = run(board, "tree");
  assert.match(tree, new RegExp(`${parent.id}.*Root`));
  assert.match(tree, new RegExp(`${child.id}.*UI`));

  fs.rmSync(dir, { recursive: true, force: true });
});

test("claim refuses another owner and unmet dependencies", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-task-"));
  const board = path.join(dir, "tasks.json");

  const first = JSON.parse(run(board, "add", "--title", "First", "--owner", "a", "--json"));
  const second = JSON.parse(run(board, "add", "--title", "Second", "--depends", first.id, "--json"));

  assert.throws(() => run(board, "claim", second.id, "--owner", "b"));
  run(board, "done", first.id, "--evidence", "ok");
  const claimed = JSON.parse(run(board, "claim", second.id, "--owner", "b", "--json"));
  assert.equal(claimed.status, "in_progress");

  fs.rmSync(dir, { recursive: true, force: true });
});
