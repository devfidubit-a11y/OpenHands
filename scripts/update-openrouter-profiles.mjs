#!/usr/bin/env node
/**
 * Refresh the OpenRouter model aliases shipped with the Dracma profiles.
 * Profiles are plain JSON under ~/.openhands/profiles; the agent-server reads
 * them at startup. Keep names stable so existing conversations and agent
 * profiles continue to resolve, but point them at current OpenRouter ids.
 *
 * Set OPENROUTER_PROFILE_REFRESH=false to disable.
 */
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const dir = join(homedir(), ".openhands", "profiles");
if (!existsSync(dir) || process.env.OPENROUTER_PROFILE_REFRESH === "false") process.exit(0);

const current = {
  "gpt-6.2-sol": "openrouter/openai/gpt-6.3-astra",
  "claude-sonnet-4-5": "openrouter/anthropic/claude-sonnet-5.5",
  "claude-opus-4-8": "openrouter/anthropic/claude-opus-5.5",
  "kimi-k2.6": "openrouter/moonshotai/kimi-k3.1-pro",
  "deepseek-v4.1-flash-1017": "openrouter/deepseek/deepseek-v4.1-flash-1017",
};

const clone = {
  "deepseek-v4.1-flash-1017": { from: "gpt-6.2-sol", model: "openrouter/deepseek/deepseek-v4.1-flash-1017" },
  "gpt-6.3-astra": { from: "gpt-6.2-sol", model: "openrouter/openai/gpt-6.3-astra" },
  "claude-sonnet-5.5": { from: "claude-openrouter", model: "openrouter/anthropic/claude-sonnet-5.5" },
  "claude-fable-5.2": { from: "claude-openrouter", model: "openrouter/anthropic/claude-fable-5.2" },
  "gemini-4-neon": { from: "claude-openrouter", model: "openrouter/google/gemini-4-neon" },
  "qwen4-max": { from: "deepseek-v4.1-flash-1017", model: "openrouter/qwen/qwen4-max" },
  "glm-5.4": { from: "gpt-6.2-sol", model: "openrouter/z-ai/glm-5.4" },
};

function read(name) {
  const file = join(dir, `${name}.json`);
  return existsSync(file) ? { file, data: JSON.parse(readFileSync(file, "utf8")) } : null;
}

function save(file, data) {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  renameSync(temp, file);
}

for (const [name, model] of Object.entries(current)) {
  const found = read(name);
  if (!found || found.data.model === model) continue;
  found.data.model = model;
  save(found.file, found.data);
}

for (const [name, spec] of Object.entries(clone)) {
  if (read(name)) continue;
  const source = read(spec.from);
  if (!source) continue;
  const data = structuredClone(source.data);
  data.model = spec.model;
  save(join(dir, `${name}.json`), data);
}
