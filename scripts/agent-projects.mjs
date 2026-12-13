#!/usr/bin/env node
/**
 * Folder/workspace manager for the OpenHands agents.
 *
 * The filesystem under PROJECTS_DIR (default /projects) is the source of
 * truth. Each project can carry .agents/project.json with the owner, assigned
 * agents and skills, status and task-board path. Destructive operations require
 * explicit --confirm and are restricted to the projects root.
 *
 * Usage:
 *   node /opt/agent-canvas/agent-projects.mjs list [--json]
 *   node ... show <name> [--json]
 *   node ... create <name> [--description "..."] [--owner NAME] [--agents a,b] [--skills a,b]
 *   node ... assign <name> [--owner NAME] [--agents a,b] [--skills a,b] [--status active|paused|archived]
 *   node ... context <name> [--text "..."] [--json]
 *   node ... rename <name> <new-name>
 *   node ... move <name> --to <path>
 *   node ... archive <name> [--json]
 *   node ... purge <name> --confirm
 *
 * PROJECTS_DIR defaults to /projects. Set AGENT_PROJECTS_DIR to override.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";

const args = process.argv.slice(2);
const root = resolve(process.env.AGENT_PROJECTS_DIR || process.env.PROJECTS_DIR || "/projects");
const command = args.shift();
if (!command) {
  console.error("Usage: agent-projects list|show|create|assign|context|rename|move|archive|purge");
  process.exit(2);
}

function takeOption(name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
  args.splice(i, 2);
  return value;
}
const takeFlag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const json = takeFlag("--json");
const confirm = takeFlag("--confirm");
const to = takeOption("--to");
const description = takeOption("--description");
const owner = takeOption("--owner");
const agents = takeOption("--agents");
const skills = takeOption("--skills");
const status = takeOption("--status");
const text = takeOption("--text");
const name = args.shift();

const metadataDir = (dir) => join(dir, ".agents");
const metadataFile = (dir) => join(metadataDir(dir), "project.json");
const safeName = (value) => {
  if (!value || value.startsWith(".") || value.includes("/") || value.includes("\\") || value.includes("..")) {
    throw new Error(`invalid project name: ${value}`);
  }
  return value;
};
const projectPath = (value) => {
  const dir = resolve(root, safeName(value));
  if (dir !== root && !dir.startsWith(`${root}/`)) throw new Error("outside projects root");
  return dir;
};
const readProject = (dir) => {
  const file = metadataFile(dir);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
};
const writeProject = (dir, data) => {
  mkdirSync(metadataDir(dir), { recursive: true });
  const temp = `${metadataFile(dir)}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, metadataFile(dir));
};
const normalizeList = (value) => [...new Set(String(value || "").split(",").map((x) => x.trim()).filter(Boolean))].sort();
const now = () => new Date().toISOString();
const projects = () => {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => {
      const dir = join(root, entry.name);
      return { name: entry.name, path: dir, meta: readProject(dir) };
    });
};
const ensureProject = (value) => {
  const dir = projectPath(value);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`project not found: ${value}`);
  return dir;
};
const ensureMetadata = (dir, value) => {
  const existing = readProject(dir);
  if (existing) return existing;
  const data = {
    schema_version: 1,
    name: basename(dir),
    path: dir,
    description: "",
    owner: "engineering-director",
    agents: [],
    skills: [],
    status: "active",
    task_board: ".agents_tmp/tasks.json",
    created_at: now(),
    updated_at: now(),
  };
  writeProject(dir, data);
  return data;
};
const output = (value) => {
  if (json) console.log(JSON.stringify(value, null, 2));
  else console.log(value);
};
const human = (p) => {
  const a = p.meta?.agents?.length ? p.meta.agents.join(",") : "-";
  const s = p.meta?.skills?.length ? p.meta.skills.join(",") : "-";
  return `${p.name}\t${p.meta?.status || "unmanaged"}\towner=${p.meta?.owner || "-"}\tagents=${a}\tskills=${s}`;
};

try {
  if (command === "list") {
    const items = projects().map((p) => ({
      name: p.name,
      path: p.path,
      status: p.meta?.status || "unmanaged",
      owner: p.meta?.owner || null,
      agents: p.meta?.agents || [],
      skills: p.meta?.skills || [],
    }));
    output(json ? items : (items.length ? items.map((p) => `${p.name}\t${p.status}\towner=${p.owner || "-"}\tagents=${p.agents.join(",") || "-"}\tskills=${p.skills.join(",") || "-"}`).join("\n") : "No projects."));
  } else if (command === "show") {
    if (!name) throw new Error("show needs a project name");
    const dir = ensureProject(name);
    const meta = ensureMetadata(dir, name);
    output(json ? meta : human({ name, meta }));
  } else if (command === "create") {
    if (!name) throw new Error("create needs a project name");
    const dir = projectPath(name);
    if (existsSync(dir)) throw new Error(`already exists: ${name}`);
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(dir, ".agents_tmp"), { recursive: true });
    const data = {
      schema_version: 1,
      name,
      path: dir,
      description: description || "",
      owner: owner || "engineering-director",
      agents: normalizeList(agents),
      skills: normalizeList(skills),
      status: "active",
      task_board: ".agents_tmp/tasks.json",
      created_at: now(),
      updated_at: now(),
    };
    writeProject(dir, data);
    output(json ? data : `created ${name} (${dir})`);
  } else if (command === "assign") {
    if (!name) throw new Error("assign needs a project name");
    const dir = ensureProject(name);
    const data = ensureMetadata(dir, name);
    if (owner) data.owner = owner;
    if (agents !== null) data.agents = normalizeList(agents);
    if (skills !== null) data.skills = normalizeList(skills);
    if (status) {
      if (!["active", "paused", "archived"].includes(status)) throw new Error("status must be active, paused or archived");
      data.status = status;
    }
    data.updated_at = now();
    writeProject(dir, data);
    output(json ? data : human({ name, meta: data }));
  } else if (command === "context") {
    if (!name) throw new Error("context needs a project name");
    const dir = ensureProject(name);
    const file = join(dir, "AGENTS.md");
    if (text) {
      writeFileSync(file, `${text.trim()}\n`, { mode: 0o600 });
      output(json ? { path: file, written: true } : `context written: ${file}`);
    } else {
      output(json ? { path: file, text: existsSync(file) ? readFileSync(file, "utf8") : "" } : (existsSync(file) ? readFileSync(file, "utf8") : `No AGENTS.md in ${dir}`));
    }
  } else if (command === "rename") {
    if (!name) throw new Error("rename needs a project name");
    const next = args.shift();
    if (!next) throw new Error("rename needs a new name");
    const oldDir = ensureProject(name);
    const newDir = projectPath(next);
    if (existsSync(newDir)) throw new Error(`already exists: ${next}`);
    renameSync(oldDir, newDir);
    const data = ensureMetadata(newDir, next);
    data.name = next;
    data.path = newDir;
    data.updated_at = now();
    writeProject(newDir, data);
    output(json ? data : `renamed ${name} -> ${next}`);
  } else if (command === "move") {
    if (!name) throw new Error("move needs a project name");
    if (!to) throw new Error("move needs --to <absolute path inside projects root>");
    const oldDir = ensureProject(name);
    const newDir = resolve(root, to);
    if (newDir !== root && !newDir.startsWith(`${root}/`)) throw new Error("outside projects root");
    if (existsSync(newDir)) throw new Error(`already exists: ${newDir}`);
    mkdirSync(join(newDir, ".."), { recursive: true });
    renameSync(oldDir, newDir);
    const data = ensureMetadata(newDir, basename(newDir));
    data.path = newDir;
    data.name = basename(newDir);
    data.updated_at = now();
    writeProject(newDir, data);
    output(json ? data : `moved to ${newDir}`);
  } else if (command === "archive") {
    if (!name) throw new Error("archive needs a project name");
    const dir = ensureProject(name);
    const archiveRoot = join(root, ".archive");
    mkdirSync(archiveRoot, { recursive: true });
    const target = join(archiveRoot, `${new Date().toISOString().replace(/[:.]/g, "-")}-${name}`);
    renameSync(dir, target);
    output(json ? { archived: target } : `archived: ${target}`);
  } else if (command === "purge") {
    if (!name) throw new Error("purge needs a project name");
    if (!confirm) throw new Error("purge requires --confirm");
    const dir = ensureProject(name);
    rmSync(dir, { recursive: true, force: false });
    output(json ? { purged: dir } : `purged: ${dir}`);
  } else {
    throw new Error(`unknown command: ${command}`);
  }
} catch (error) {
  console.error(`agent-projects: ${error.message}`);
  process.exit(1);
}
