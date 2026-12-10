#!/usr/bin/env node
/**
 * Local Docker build helper.
 *
 * Reads version pins from config/defaults.json and invokes `docker build`
 * with the correct --build-arg values so developers never need to remember
 * (or hardcode) version strings.
 *
 * Usage:
 *   node scripts/docker-build.mjs                      # defaults
 *   node scripts/docker-build.mjs --tag my-tag          # custom tag
 *   node scripts/docker-build.mjs -- --no-cache         # extra docker args
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, "..");

const config = JSON.parse(
  readFileSync(join(projectRoot, "config", "defaults.json"), "utf-8"),
);

const agentServerImage = `${config.images.agentServer}:${config.versions.agentServer}-python`;
const agentServerVersion = config.versions.agentServer;
const agentServerSdkVersion =
  process.env.AGENT_SERVER_SDK_VERSION?.trim() || "";
const automationVersion = config.versions.automation;
const canvasBasePath = config.paths.canvasBasePath;
const agentServerSdkGitRef =
  process.env.AGENT_SERVER_SDK_GIT_REF?.trim() || "";
const agentServerSdkGitRepo =
  process.env.AGENT_SERVER_SDK_GIT_REPO?.trim() ||
  "https://github.com/OpenHands/software-agent-sdk";
const buildGitSha =
  process.env.OPENHANDS_BUILD_GIT_SHA?.trim() ||
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: projectRoot,
    encoding: "utf8",
  }).trim();

// Parse CLI: --tag <name> and everything after -- is passed to docker build
let tag = "agent-canvas:local";
const extraArgs = [];
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--tag" && i + 1 < args.length) {
    tag = args[++i];
  } else if (args[i] === "--") {
    extraArgs.push(...args.slice(i + 1));
    break;
  } else {
    extraArgs.push(args[i]);
  }
}

const cmd = [
  "docker",
  "build",
  "-f",
  "docker/Dockerfile",
  "--build-arg",
  `AGENT_SERVER_IMAGE=${agentServerImage}`,
  "--build-arg",
  `AGENT_SERVER_VERSION=${agentServerVersion}`,
  "--build-arg",
  `AGENT_SERVER_SDK_VERSION=${agentServerSdkVersion}`,
  "--build-arg",
  `AUTOMATION_VERSION=${automationVersion}`,
  "--build-arg",
  `AGENT_CANVAS_VERSION=${config.versions.agentCanvas}`,
  "--build-arg",
  `OPENHANDS_BUILD_GIT_SHA=${buildGitSha}`,
  "--build-arg",
  "OPENHANDS_BUILD_GIT_REF=refs/heads/main",
  "--build-arg",
  `VITE_BASE_PATH=${canvasBasePath}`,
  "--build-arg",
  `VITE_USER_PROMPT_QUEUE=${process.env.OH_USER_PROMPT_QUEUE === "true" ? "true" : "false"}`,
  "--build-arg",
  `AGENT_SERVER_SDK_GIT_REF=${agentServerSdkGitRef}`,
  "--build-arg",
  `AGENT_SERVER_SDK_GIT_REPO=${agentServerSdkGitRepo}`,
  "-t",
  tag,
  ...extraArgs,
  ".",
];

console.log(`Agent Server image      : ${agentServerImage}`);
console.log(`Automation version      : ${automationVersion}`);
console.log(`Canvas base path        : ${canvasBasePath}`);
console.log(`Agent Server SDK version: ${agentServerSdkVersion || agentServerVersion}`);
console.log(`Agent Server SDK ref    : ${agentServerSdkGitRef || "(release image)"}`);
console.log(`Agent Server SDK repo   : ${agentServerSdkGitRef ? agentServerSdkGitRepo : "(not used)"}`);
console.log(`Tag                     : ${tag}`);
console.log(`\n$ ${cmd.join(" ")}\n`);

try {
  execFileSync(cmd[0], cmd.slice(1), {
    cwd: projectRoot,
    stdio: "inherit",
  });
} catch (err) {
  process.exit(err.status || 1);
}
