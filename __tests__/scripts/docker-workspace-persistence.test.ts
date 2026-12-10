// @vitest-environment node
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const dockerfile = readFileSync(
  path.join(repoRoot, "docker/Dockerfile"),
  "utf-8",
);
const stages = dockerfile.split(/^(?=FROM )/m);
// Match the build stage by name: its base image tag moves on its own.
const buildStage = stages.find((stage) => / AS frontend-build$/m.test(stage));

// The base dir the image bakes into the bundle; conversations get <base>/<hex>.
// A relative base is anchored to the agent-server's home, which the image does
// not persist (#18960).
const bakedWorkingDir =
  buildStage?.match(/^ARG VITE_WORKING_DIR="?([^"\n]+)"?$/m)?.[1] ?? "";

describe("Docker workspace persistence", () => {
  it("bakes an absolute working dir inside a persisted volume", () => {
    const volumes = JSON.parse(
      dockerfile.match(/^VOLUME (\[.+\])$/m)?.[1] ?? "[]",
    ) as string[];

    expect(path.posix.isAbsolute(bakedWorkingDir)).toBe(true);
    expect(
      volumes.some(
        (volume) =>
          bakedWorkingDir === volume ||
          bakedWorkingDir.startsWith(`${volume}/`),
      ),
    ).toBe(true);
  });

  it("pre-creates the baked working dir in the final image", () => {
    const created = stages
      .at(-1)
      ?.match(/^RUN mkdir -p ([^&]+)&&/m)?.[1]
      .trim()
      .split(/[\s\\]+/);

    expect(created).toContain(bakedWorkingDir);
  });
});

const composeAvailable =
  spawnSync("docker", ["compose", "version"], { cwd: repoRoot }).status === 0;

describe("Durable prompt queue build wiring", () => {
  const compose = readFileSync(
    path.join(repoRoot, "docker/compose.yml"),
    "utf-8",
  );
  const buildScript = readFileSync(
    path.join(repoRoot, "scripts/docker-build.mjs"),
    "utf-8",
  );
  const dockerfile = readFileSync(
    path.join(repoRoot, "docker/Dockerfile"),
    "utf-8",
  );

  it("bakes the runtime queue switch into the frontend build", () => {
    expect(compose).toContain(
      "VITE_USER_PROMPT_QUEUE: ${OH_USER_PROMPT_QUEUE:-false}",
    );
    expect(buildScript).toContain(
      '`VITE_USER_PROMPT_QUEUE=${process.env.OH_USER_PROMPT_QUEUE === "true" ? "true" : "false"}`',
    );
    expect(compose).toContain(
      "AGENT_PROFILES_LLM_PROFILE: ${AGENT_PROFILES_LLM_PROFILE:-deepseek-v4.1-flash-1017}",
    );
  });

  it("can build the queue-capable Agent Server from one SDK revision", () => {
    expect(compose).toContain(
      "AGENT_SERVER_SDK_GIT_REF: ${AGENT_SERVER_SDK_GIT_REF:-}",
    );
    expect(compose).toContain("AGENT_SERVER_SDK_GIT_REPO:");
    expect(buildScript).toContain(
      "`AGENT_SERVER_SDK_GIT_REF=${agentServerSdkGitRef}`",
    );
    expect(buildScript).toContain(
      "`AGENT_SERVER_SDK_GIT_REPO=${agentServerSdkGitRepo}`",
    );
    expect(dockerfile).toContain(
      'BASE_GIT_URL="git+${AGENT_SERVER_SDK_GIT_REPO}@${AGENT_SERVER_SDK_GIT_REF}"',
    );
  });
});

describe.skipIf(!composeAvailable)("Docker Compose workspace mounts", () => {
  function services(...files: string[]) {
    const result = spawnSync(
      "docker",
      [
        "compose",
        "--env-file",
        "docker/.env.example",
        "--profile",
        "docker",
        ...files.flatMap((file) => ["-f", `docker/${file}`]),
        "config",
        "--format",
        "json",
      ],
      { cwd: repoRoot, encoding: "utf-8" },
    );

    expect(result.status, result.stderr).toBe(0);
    return JSON.parse(result.stdout).services;
  }

  it("binds the Kingston workspace at the same path in Canvas and its Docker engine when opted in", () => {
    const base = services("compose.yml");
    const enabled = services("compose.yml", "compose.kingston.yml");
    const workspacePath = "/Volumes/KINGSTON";

    for (const name of ["agent-canvas", "docker"]) {
      expect(enabled[name].volumes).toEqual([
        ...base[name].volumes,
        expect.objectContaining({
          type: "bind",
          source: workspacePath,
          target: workspacePath,
          bind: expect.objectContaining({ create_host_path: false }),
        }),
      ]);
    }
    expect(enabled.memory.volumes).toEqual(base.memory.volumes);
  });

  it("publishes Flutter on loopback and preserves the Canvas configuration and internal memory port", () => {
    const base = services("compose.yml");
    const enabled = services("compose.yml", "compose.flutter-web.yml");

    expect(enabled["agent-canvas"]).toEqual(base["agent-canvas"]);
    expect(enabled["flutter-web"].ports).toEqual([
      expect.objectContaining({
        host_ip: "127.0.0.1",
        published: "8765",
        target: 8765,
      }),
    ]);
    expect(enabled.memory.ports).toEqual([
      expect.objectContaining({
        host_ip: "127.0.0.1",
        published: "8766",
        target: 8765,
      }),
    ]);
    expect(enabled.memory.volumes).toEqual(base.memory.volumes);
  });
});
