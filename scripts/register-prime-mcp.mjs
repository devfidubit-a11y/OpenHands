#!/usr/bin/env node
/**
 * Register the Prime Agent A2A MCP server (`prime_agent`) for every agent
 * (OpenHands and ACP). The Prime Agent server runs on the host:
 *
 *   prime-agent --mode a2a --a2a-host 0.0.0.0 --a2a-port 7800 \
 *     --a2a-clients ~/.prime/a2a-clients.json --cwd /path/to/projects
 *
 * Set PRIME_AGENT_URL (for example http://host.docker.internal:7800/) and
 * PRIME_AGENT_TOKEN in docker/.env. Idempotent and never fatal, like
 * register-memory-mcp.mjs.
 */

import { pathToFileURL } from "node:url";

import { registerMcpServer } from "./register-memory-mcp.mjs";

export const PRIME_AGENT_MCP_KEY = "prime_agent";

export function buildPrimeAgentMcpServer(env) {
  const entry = {
    transport: "stdio",
    command: "node",
    args: [
      env.PRIME_AGENT_MCP_SCRIPT ||
        "/opt/agent-canvas/prime-agent-mcp.mjs",
    ],
    env: {
      PRIME_AGENT_URL: env.PRIME_AGENT_URL,
      PRIME_AGENT_TOKEN: env.PRIME_AGENT_TOKEN || "",
      PRIME_AGENT_TIMEOUT_MS: env.PRIME_AGENT_TIMEOUT_MS || "600000",
      ...(env.PRIME_AGENT_MAX_CHARS
        ? { PRIME_AGENT_MAX_CHARS: env.PRIME_AGENT_MAX_CHARS }
        : {}),
      ...(env.PRIME_AGENT_HOST_PROJECTS_DIR
        ? { PRIME_AGENT_HOST_PROJECTS_DIR: env.PRIME_AGENT_HOST_PROJECTS_DIR }
        : {}),
      ...(env.PRIME_AGENT_HOST_DOCUMENTS_DIR
        ? { PRIME_AGENT_HOST_DOCUMENTS_DIR: env.PRIME_AGENT_HOST_DOCUMENTS_DIR }
        : {}),
    },
    timeout: Number(env.PRIME_AGENT_TIMEOUT_MS || 600_000),
    description:
      "Prime Agent over A2A: delegate a coding/research task to the Prime Agent on the Docker host (its own skills, subagents and current model). Tools: prime_agent_send, prime_agent_get_task, prime_agent_list_tasks",
  };
  return entry;
}

export async function registerPrimeAgentMcp(env = process.env, log = console.log) {
  if (!env.PRIME_AGENT_URL) {
    log("[prime-agent] PRIME_AGENT_URL not set; skipping Prime Agent MCP registration");
    return "skipped";
  }
  return registerMcpServer(env, PRIME_AGENT_MCP_KEY, buildPrimeAgentMcpServer(env), {
    log,
    tag: "prime-agent",
  });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  registerPrimeAgentMcp().catch((err) => {
    console.log(`[prime-agent] registration error: ${err.message}`);
  });
}
