#!/usr/bin/env node
/**
 * `prime_agent` MCP server (stdio): delegates tasks to a Prime Agent A2A
 * server started on the Docker host with:
 *
 *   prime-agent --mode a2a --a2a-host 0.0.0.0 --a2a-port 7800 \
 *     --a2a-clients /path/to/a2a-clients.json --cwd /path/to/projects
 *
 * Every agent in Agent Canvas (OpenHands and ACP) gets these tools:
 *   prime_agent_send       send a prompt/task and wait for the answer
 *   prime_agent_get_task   read a task by id (long-running work)
 *   prime_agent_list_tasks list recent Prime Agent tasks
 *
 * Env: PRIME_AGENT_URL (default http://host.docker.internal:7800/),
 * PRIME_AGENT_TOKEN (bearer token from --a2a-clients),
 * PRIME_AGENT_TIMEOUT_MS (per request, default 600000),
 * PRIME_AGENT_MAX_CHARS (tool output cap, default 20000),
 * PRIME_AGENT_HOST_PROJECTS_DIR / PRIME_AGENT_HOST_DOCUMENTS_DIR: rewrite
 * the container paths /projects and /documents to host paths the Prime Agent
 * process can open.
 */

import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

export const PRIME_AGENT_TOOLS = [
  {
    name: "prime_agent_send",
    description:
      "Send a task to Prime Agent (a separate coding/research agent running on the Docker host with its own skills, subagents and current model) over A2A and return its answer. Use it to delegate: the prompt should state the repository/folder (paths under /projects or /documents are translated automatically), the goal, constraints and the evidence you expect. Reuse the returned context_id to continue the same Prime Agent conversation. If the task is still running the reply carries a task_id: call prime_agent_get_task to read it later.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "The full task or question for Prime Agent",
        },
        context_id: {
          type: "string",
          description:
            "Previous task's context_id to continue that Prime Agent conversation",
        },
        timeout_ms: {
          type: "number",
          description: "HTTP wait limit in milliseconds (default 600000)",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "prime_agent_get_task",
    description:
      "Read the current state and answer of a Prime Agent A2A task by task_id (for tasks that were still working when prime_agent_send returned).",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string", description: "Task id returned by prime_agent_send" },
      },
      required: ["task_id"],
    },
  },
  {
    name: "prime_agent_list_tasks",
    description:
      "List recent Prime Agent A2A tasks with their state, context id and a short answer preview.",
    inputSchema: {
      type: "object",
      properties: {
        page_size: {
          type: "number",
          description: "How many tasks to return (default 10, max 50)",
        },
      },
    },
  },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Rewrite container roots (/projects, /documents) to host paths. */
export function rewriteContainerPaths(text, env = process.env) {
  let output = String(text ?? "");
  const maps = [
    ["/projects", env.PRIME_AGENT_HOST_PROJECTS_DIR],
    ["/documents", env.PRIME_AGENT_HOST_DOCUMENTS_DIR],
  ];
  for (const [from, to] of maps) {
    if (!to) continue;
    const hostRoot = String(to).replace(/\/+$/, "");
    if (!hostRoot) continue;
    const pattern = new RegExp(`${escapeRegExp(from)}(?=$|[/\\s"'\`),.:;])`, "g");
    output = output.replace(pattern, hostRoot);
  }
  return output;
}

function joinParts(parts) {
  return (Array.isArray(parts) ? parts : [])
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .filter((value) => value.trim().length > 0)
    .join("\n");
}

/** Extract the final answer from a task's artifacts or last agent message. */
export function extractTaskText(task) {
  if (!task) return "";
  const artifacts = Array.isArray(task.artifacts) ? task.artifacts : [];
  const fromArtifacts = artifacts
    .map((artifact) => joinParts(artifact?.parts))
    .filter(Boolean);
  if (fromArtifacts.length) return fromArtifacts.join("\n\n");
  const history = Array.isArray(task.history) ? task.history : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (message?.role !== "ROLE_AGENT") continue;
    const text = joinParts(message.parts);
    if (text.trim()) return text;
  }
  return "";
}

function shorten(text, maxChars) {
  const value = String(text ?? "");
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}\n\n… (truncated at ${maxChars} chars)`;
}

export function formatTask(task, env = process.env) {
  const maxChars = Number(env.PRIME_AGENT_MAX_CHARS || 20_000);
  const state = task?.status?.state ?? "unknown";
  const header = [
    `task_id: ${task?.id ?? "(none)"}`,
    `context_id: ${task?.contextId ?? "(none)"}`,
    `state: ${state}`,
  ].join("\n");
  const body = shorten(extractTaskText(task), maxChars);
  return body ? `${header}\n\n${body}` : header;
}

function textResult(text) {
  return { content: [{ type: "text", text }] };
}

function errorResult(text) {
  return { isError: true, content: [{ type: "text", text }] };
}

export function createPrimeHandlers(env = process.env, fetchImpl = fetch) {
  const baseUrl = (env.PRIME_AGENT_URL || "http://host.docker.internal:7800/").replace(/\/?$/, "/");
  const token = env.PRIME_AGENT_TOKEN || "";
  const defaultTimeout = Number(env.PRIME_AGENT_TIMEOUT_MS || 600_000);
  let nextId = 0;

  async function rpc(method, params, timeoutMs = defaultTimeout) {
    if (!token) throw new Error("PRIME_AGENT_TOKEN is not configured");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    nextId += 1;
    try {
      const response = await fetchImpl(baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "A2A-Version": "1.0",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: String(nextId),
          method,
          params,
        }),
        signal: controller.signal,
      });
      const raw = await response.text();
      if (!response.ok) {
        throw new Error(
          `Prime Agent A2A HTTP ${response.status}: ${raw.slice(0, 600)}`,
        );
      }
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        throw new Error(`Prime Agent A2A returned invalid JSON: ${raw.slice(0, 400)}`);
      }
      if (payload.error) {
        const error = payload.error;
        throw new Error(
          `Prime Agent A2A ${method} error: ${error.message ?? JSON.stringify(error).slice(0, 500)}`,
        );
      }
      if (!("result" in payload)) {
        throw new Error(`Prime Agent A2A ${method} returned no result`);
      }
      return payload.result;
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error(
          `Prime Agent A2A ${method} timed out after ${timeoutMs}ms. Use prime_agent_list_tasks or prime_agent_get_task if it continues.`,
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async prime_agent_send({ prompt, context_id = null, timeout_ms = null } = {}) {
      const text = String(prompt ?? "").trim();
      if (!text) throw new Error("prompt is empty");
      const message = {
        role: "ROLE_USER",
        messageId: randomUUID(),
        parts: [{ text: rewriteContainerPaths(text, env) }],
      };
      if (context_id) message.contextId = String(context_id);
      const timeoutMs = timeout_ms
        ? Math.max(1000, Math.min(1_800_000, Number(timeout_ms)))
        : defaultTimeout;
      const result = await rpc("SendMessage", { message }, timeoutMs);
      const task = result?.task ?? result;
      return textResult(formatTask(task, env));
    },

    async prime_agent_get_task({ task_id } = {}) {
      const id = String(task_id ?? "").trim();
      if (!id) throw new Error("task_id is empty");
      const task = await rpc("GetTask", { id });
      return textResult(formatTask(task, env));
    },

    async prime_agent_list_tasks({ page_size = 10 } = {}) {
      const size = Math.max(1, Math.min(50, Number(page_size) || 10));
      const result = await rpc("ListTasks", { pageSize: size });
      const tasks = Array.isArray(result?.tasks) ? result.tasks : [];
      if (!tasks.length) return textResult("No Prime Agent tasks.");
      const lines = tasks.map((task) => {
        const preview = extractTaskText(task).replace(/\s+/g, " ").slice(0, 180);
        const state = task?.status?.state ?? "unknown";
        return `- ${task?.id} · ${state} · context=${task?.contextId ?? "-"}${preview ? ` · ${preview}` : ""}`;
      });
      return textResult(lines.join("\n"));
    },
  };
}

/** Handles one JSON-RPC message; returns the response or null. */
export async function handlePrimeMessage(message, handlers) {
  const { id, method, params } = message ?? {};
  if (id === undefined || id === null) return null;
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  if (method === "initialize")
    return reply({
      protocolVersion: params?.protocolVersion ?? "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: { name: "prime_agent", version: "1" },
    });
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: PRIME_AGENT_TOOLS });
  if (method === "tools/call") {
    const handler = handlers[params?.name];
    if (!handler)
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `unknown tool ${params?.name}` },
      };
    try {
      return reply(await handler(params?.arguments ?? {}));
    } catch (error) {
      return reply(errorResult(error.message));
    }
  }
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `method not found: ${method}` },
  };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const handlers = createPrimeHandlers();
  const inFlight = new Set();
  let buffer = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const task = handlePrimeMessage(message, handlers).then((response) => {
        if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
      });
      inFlight.add(task);
      task.finally(() => inFlight.delete(task));
    }
  });
  process.stdin.on("end", async () => {
    await Promise.allSettled([...inFlight]);
    process.exit(0);
  });
}
