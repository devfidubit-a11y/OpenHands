#!/usr/bin/env node
/**
 * Install the managed user-prompt memory hook where the Agent Server reads it.
 *
 * openhands-agent-server 1.71.1 loads hooks from
 *   {workspace}/.openhands/hooks.json
 *   ~/.openhands/hooks.json   (or $OH_PERSISTENCE_DIR/hooks.json)
 * It does not read OH_MANAGED_HOOKS_FILE. This script merges the managed
 * memory-recall hook into the user file, preserving any user hooks and
 * staying idempotent across container restarts.
 *
 * Env: MEMORY_AUTO_RECALL=false disables it; MEMORY_RECALL_HOOKS_FILE
 * overrides the managed source; OH_PERSISTENCE_DIR overrides the state dir.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const managedPath =
  process.env.MEMORY_RECALL_HOOKS_FILE ||
  "/opt/agent-canvas/memory-recall-hooks.json";
const persistenceDir =
  process.env.OH_PERSISTENCE_DIR || join(homedir(), ".openhands");
const targetPath = join(persistenceDir, "hooks.json");

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.log(`[memory-recall] cannot read ${path}: ${error.message}`);
    return null;
  }
}

function commandOf(handler) {
  return (handler?.hooks ?? []).map((hook) => hook?.command).filter(Boolean);
}

function main() {
  if (process.env.MEMORY_AUTO_RECALL === "false") {
    console.log("[memory-recall] disabled by MEMORY_AUTO_RECALL=false");
    return;
  }
  if (!existsSync(managedPath)) {
    console.log(`[memory-recall] no managed hook file at ${managedPath}`);
    return;
  }
  const managed = readJson(managedPath);
  if (!managed || typeof managed !== "object") return;

  const existing = existsSync(targetPath) ? readJson(targetPath) : {};
  if (existing === null) {
    console.log("[memory-recall] keeping the existing hooks file untouched");
    return;
  }
  const merged = { ...(existing ?? {}) };
  let changed = false;

  for (const [event, handlers] of Object.entries(managed)) {
    if (!Array.isArray(handlers)) continue;
    const current = Array.isArray(merged[event]) ? [...merged[event]] : [];
    const known = new Set(current.flatMap(commandOf));
    const additions = handlers.filter((handler) =>
      commandOf(handler).every((command) => !known.has(command)),
    );
    if (additions.length > 0) {
      merged[event] = [...current, ...additions];
      changed = true;
    } else if (!Array.isArray(merged[event])) {
      merged[event] = current;
    }
  }

  if (!changed && existsSync(targetPath)) {
    console.log(`[memory-recall] hook already installed in ${targetPath}`);
    return;
  }
  mkdirSync(dirname(targetPath), { recursive: true });
  const temp = `${targetPath}.tmp-${process.pid}`;
  writeFileSync(temp, `${JSON.stringify(merged, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, targetPath);
  console.log(`[memory-recall] installed managed hook in ${targetPath}`);
}

main();
