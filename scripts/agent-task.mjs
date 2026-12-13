#!/usr/bin/env node
/**
 * Shared task board for OpenHands agents.
 *
 * The board is a JSON file in the workspace (default:
 * .agents_tmp/tasks.json). Parent agents create and assign tasks; child agents
 * claim them, record evidence and close them. The file is intentionally plain
 * JSON so it survives restarts and can be inspected without a service.
 *
 * Usage:
 *   node scripts/agent-task.mjs list [--status pending] [--owner NAME] [--json]
 *   node scripts/agent-task.mjs next [--json]
 *   node scripts/agent-task.mjs add --title "..." [--description "..."] \
 *        [--owner NAME] [--parent T-0001] [--priority P1] [--depends T-0001,T-0002]
 *   node scripts/agent-task.mjs assign T-0001 --owner NAME
 *   node scripts/agent-task.mjs claim T-0001 --owner NAME
 *   node scripts/agent-task.mjs update T-0001 --status in_progress --note "..."
 *   node scripts/agent-task.mjs done T-0001 --evidence "tests: 12 passed"
 *   node scripts/agent-task.mjs show T-0001 [--json]
 *   node scripts/agent-task.mjs tree
 *
 * Use --board /absolute/path/tasks.json or AGENT_TASK_BOARD when the parent and
 * children run in different workspaces/worktrees.
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);

function takeOption(name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${name} needs a value`);
  }
  args.splice(i, 2);
  return value;
}

function takeFlag(name) {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
}

const boardOption = takeOption("--board");
const json = takeFlag("--json");
const command = args.shift();
if (!command) {
  console.error("Missing command. Run with no arguments for usage.");
  process.exit(2);
}

const boardPath = path.resolve(
  boardOption || process.env.AGENT_TASK_BOARD || path.join(process.cwd(), ".agents_tmp", "tasks.json"),
);
const lockPath = `${boardPath}.lock`;
const now = () => new Date().toISOString();
const statuses = new Set(["pending", "in_progress", "blocked", "review", "done", "cancelled"]);

function emptyBoard() {
  return { version: 1, next_id: 1, updated_at: now(), tasks: [] };
}

function loadBoard() {
  if (!fs.existsSync(boardPath)) return emptyBoard();
  const data = JSON.parse(fs.readFileSync(boardPath, "utf8"));
  if (!Array.isArray(data.tasks)) throw new Error(`Invalid task board: ${boardPath}`);
  return data;
}

function saveBoard(data) {
  fs.mkdirSync(path.dirname(boardPath), { recursive: true });
  data.updated_at = now();
  const temp = `${boardPath}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temp, boardPath);
}

function withBoard(fn) {
  fs.mkdirSync(path.dirname(boardPath), { recursive: true });
  let fd = null;
  for (let attempt = 0; attempt < 50 && fd === null; attempt += 1) {
    try {
      fd = fs.openSync(lockPath, "wx");
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        const age = Date.now() - fs.statSync(lockPath).mtimeMs;
        if (age > 60_000) fs.unlinkSync(lockPath);
      } catch { /* the owner may have released it */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  if (fd === null) throw new Error(`Task board is locked: ${lockPath}`);
  try {
    const board = loadBoard();
    const result = fn(board);
    if (result?.mutated) saveBoard(board);
    return result?.value;
  } finally {
    fs.closeSync(fd);
    try { fs.unlinkSync(lockPath); } catch { /* another process may own it */ }
  }
}

function findTask(board, id) {
  const task = board.tasks.find((item) => item.id === id);
  if (!task) throw new Error(`Task not found: ${id}`);
  return task;
}

function taskForOutput(task) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    owner: task.owner,
    parent: task.parent,
    depends_on: task.depends_on,
    description: task.description,
    handoff: task.handoff,
    evidence: task.evidence,
    updated_at: task.updated_at,
  };
}

function printTask(task) {
  console.log(
    `${task.id} [${task.status}] ${task.priority} ${task.owner ? `@${task.owner}` : "unassigned"}  ${task.title}`,
  );
  if (task.parent) console.log(`  parent: ${task.parent}`);
  if (task.depends_on.length) console.log(`  depends: ${task.depends_on.join(", ")}`);
  if (task.description) console.log(`  ${task.description}`);
  if (task.handoff) console.log(`  handoff: ${task.handoff}`);
  if (task.evidence) console.log(`  evidence: ${task.evidence}`);
}

function requireStatus(value) {
  if (!statuses.has(value)) {
    throw new Error(`status must be one of: ${[...statuses].join(", ")}`);
  }
  return value;
}

function checkDependencies(board, task) {
  for (const id of task.depends_on) {
    const dep = board.tasks.find((item) => item.id === id);
    if (!dep) throw new Error(`Unknown dependency: ${id}`);
    if (dep.status !== "done") throw new Error(`Dependency ${id} is ${dep.status}`);
  }
}

function checkChildren(board, task) {
  const open = board.tasks.filter(
    (item) =>
      item.parent === task.id &&
      item.status !== "done" &&
      item.status !== "cancelled",
  );
  if (open.length) {
    throw new Error(`Open child tasks: ${open.map((item) => item.id).join(", ")}`);
  }
}

function createTask(board, values) {
  const id = `T-${String(board.next_id).padStart(4, "0")}`;
  board.next_id += 1;
  const task = {
    id,
    title: values.title,
    description: values.description || "",
    status: "pending",
    priority: values.priority || "P2",
    owner: values.owner || null,
    parent: values.parent || null,
    depends_on: values.depends_on || [],
    created_at: now(),
    updated_at: now(),
    notes: [{ at: now(), by: values.by || values.owner || "system", text: "created" }],
    handoff: values.handoff || "",
    evidence: "",
  };
  if (!/^P[0-3]$/.test(task.priority)) throw new Error("priority must be P0, P1, P2 or P3");
  if (task.parent) findTask(board, task.parent);
  for (const id of task.depends_on) findTask(board, id);
  board.tasks.push(task);
  return task;
}

function addNote(task, note, by) {
  if (!note) return;
  task.notes.push({ at: now(), by: by || task.owner || "system", text: note });
}

try {
  const result = withBoard((board) => {
    if (command === "list") {
      const status = takeOption("--status");
      const owner = takeOption("--owner");
      const parent = takeOption("--parent");
      let tasks = board.tasks;
      if (status) tasks = tasks.filter((task) => task.status === status);
      if (owner) tasks = tasks.filter((task) => task.owner === owner);
      if (parent) tasks = tasks.filter((task) => task.parent === parent);
      tasks.sort((a, b) => a.priority.localeCompare(b.priority) || a.created_at.localeCompare(b.created_at));
      return { value: tasks.map(taskForOutput) };
    }

    if (command === "next") {
      const tasks = board.tasks
        .filter((task) => task.status === "pending" && !task.owner)
        .filter((task) => task.depends_on.every((id) => board.tasks.find((item) => item.id === id)?.status === "done"))
        .sort((a, b) => a.priority.localeCompare(b.priority) || a.created_at.localeCompare(b.created_at));
      return { value: tasks.length ? taskForOutput(tasks[0]) : null };
    }

    if (command === "add") {
      const title = takeOption("--title") || args.join(" ").trim();
      if (!title) throw new Error("add needs --title");
      const depends = (takeOption("--depends") || "").split(",").map((item) => item.trim()).filter(Boolean);
      const task = createTask(board, {
        title,
        description: takeOption("--description") || "",
        owner: takeOption("--owner") || null,
        parent: takeOption("--parent") || null,
        priority: takeOption("--priority") || "P2",
        depends_on: depends,
        handoff: takeOption("--handoff") || "",
        by: takeOption("--by") || null,
      });
      return { mutated: true, value: taskForOutput(task) };
    }

    const id = args.shift();

    if (command === "show") {
      return { value: taskForOutput(findTask(board, id)) };
    }

    if (command === "assign") {
      const task = findTask(board, id);
      const owner = takeOption("--owner");
      if (!owner) throw new Error("assign needs --owner");
      task.owner = owner;
      task.updated_at = now();
      addNote(task, takeOption("--note") || `assigned to ${owner}`, takeOption("--by"));
      return { mutated: true, value: taskForOutput(task) };
    }

    if (command === "claim") {
      const task = findTask(board, id);
      const owner = takeOption("--owner");
      if (!owner) throw new Error("claim needs --owner");
      checkDependencies(board, task);
      if (["done", "cancelled"].includes(task.status)) throw new Error(`Task is ${task.status}`);
      if (task.owner && task.owner !== owner) throw new Error(`Task is owned by ${task.owner}`);
      task.owner = owner;
      task.status = "in_progress";
      task.updated_at = now();
      addNote(task, takeOption("--note") || "claimed", takeOption("--by") || owner);
      return { mutated: true, value: taskForOutput(task) };
    }

    if (command === "handoff") {
      const task = findTask(board, id);
      const text = takeOption("--text") || args.join(" ").trim();
      if (!text) throw new Error("handoff needs --text");
      task.handoff = text;
      task.updated_at = now();
      addNote(task, takeOption("--note") || "handoff updated", takeOption("--by"));
      return { mutated: true, value: taskForOutput(task) };
    }

    if (command === "update") {
      const task = findTask(board, id);
      const status = takeOption("--status");
      const owner = takeOption("--owner");
      const note = takeOption("--note");
      if (status) {
        requireStatus(status);
        if (status === "in_progress") checkDependencies(board, task);
        if (status === "done") checkChildren(board, task);
        task.status = status;
      }
      if (owner) task.owner = owner;
      task.updated_at = now();
      addNote(task, note, takeOption("--by"));
      return { mutated: true, value: taskForOutput(task) };
    }

    if (command === "done") {
      const task = findTask(board, id);
      const evidence = takeOption("--evidence");
      if (!evidence) throw new Error("done needs --evidence");
      checkDependencies(board, task);
      checkChildren(board, task);
      task.status = "done";
      task.evidence = evidence;
      task.updated_at = now();
      addNote(task, takeOption("--note") || "done", takeOption("--by"));
      return { mutated: true, value: taskForOutput(task) };
    }

    if (command === "tree") {
      const render = (parent, depth) => board.tasks
        .filter((task) => task.parent === parent)
        .flatMap((task) => [`${"  ".repeat(depth)}- ${task.id} [${task.status}] ${task.title}`, ...render(task.id, depth + 1)]);
      const roots = board.tasks.filter((task) => !task.parent);
      const lines = roots.flatMap((task) => [`- ${task.id} [${task.status}] ${task.title}`, ...render(task.id, 1)]);
      return { value: lines.join("\n") || "No tasks." };
    }

    throw new Error(`Unknown command: ${command}`);
  });

  if (command === "list") {
    if (json) console.log(JSON.stringify(result, null, 2));
    else if (!result.length) console.log("No tasks.");
    else result.forEach(printTask);
  } else if (command === "tree") {
    console.log(result);
  } else if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (command === "next") {
    if (result) printTask(result); else console.log("No unassigned pending tasks.");
  } else if (result) {
    printTask(result);
  }
} catch (error) {
  console.error(`agent-task: ${error.message}`);
  process.exit(1);
}
