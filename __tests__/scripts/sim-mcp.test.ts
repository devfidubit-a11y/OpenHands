// @ts-nocheck -- tests a plain-JS script: allowJs infers `= null` defaults as type null.
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SIM_TOOLS,
  createSimHandlers,
  flutterArgs,
  handleSimMessage,
  hostPath,
  parseDevices,
  parsePathMap,
  pickDevice,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/sim-mcp.mjs";

const SIMCTL_JSON = JSON.stringify({
  devices: {
    "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [
      { name: "iPhone 17", udid: "AAA", state: "Booted", isAvailable: true },
      { name: "iPhone 16", udid: "BBB", state: "Shutdown", isAvailable: true },
    ],
    "com.apple.CoreSimulator.SimRuntime.iOS-27-0": [
      { name: "iPhone 17", udid: "CCC", state: "Shutdown", isAvailable: true },
      { name: "Old", udid: "DDD", state: "Shutdown", isAvailable: false },
    ],
  },
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQEZH7DwABzAFGTF68UQAAAABJRU5ErkJggg==",
  "base64",
);

describe("sim-mcp helpers", () => {
  it("maps container paths to host paths and refuses others", () => {
    const map = parsePathMap("/projects=/Users/me/p, /documents=/Users/me/d");
    expect(hostPath("/projects/app", map)).toBe("/Users/me/p/app");
    expect(hostPath("/Users/me/d/x", map)).toBe("/Users/me/d/x");
    expect(() => hostPath("/etc/passwd", map)).toThrow(/fuera/);
    expect(() => hostPath("/projects/../etc", map)).toThrow(/fuera/);
    expect(hostPath("/anything", [])).toBe("/anything");
  });

  it("lists available devices and picks booted, by name or by udid", () => {
    const devices = parseDevices(SIMCTL_JSON);
    expect(devices.map((d) => d.udid)).toEqual(["AAA", "BBB", "CCC"]);
    expect(devices[0].os).toBe("iOS 26.5");
    expect(pickDevice(devices).udid).toBe("AAA");
    expect(pickDevice(devices, "ccc").udid).toBe("CCC");
    // same name twice: the booted one wins
    expect(pickDevice(devices, "iPhone 17").udid).toBe("AAA");
    const off = devices.map((d) => ({ ...d, state: "Shutdown" }));
    expect(pickDevice(off, "iPhone 17").udid).toBe("CCC"); // newest OS
    expect(() => pickDevice(off)).toThrow(/sim_boot/);
    expect(() => pickDevice(devices, "Pixel")).toThrow(/no existe/);
  });

  it("allows only non-interactive flutter subcommands", () => {
    expect(flutterArgs(["test", "-d", "AAA"])).toEqual(["test", "-d", "AAA"]);
    expect(flutterArgs("pub get")).toEqual(["pub", "get"]);
    expect(() => flutterArgs(["run"])).toThrow(/flutter_run_ios/);
    expect(() => flutterArgs([])).toThrow();
  });
});

describe("sim-mcp handlers", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0))
      rmSync(dir, { recursive: true, force: true });
  });

  function fakeRun(log: string[][]) {
    return async (cmd: string, args: string[]) => {
      log.push([cmd, ...args]);
      if (args[1] === "list") return { stdout: SIMCTL_JSON, stderr: "" };
      if (cmd.endsWith("PlistBuddy"))
        return { stdout: "com.example.app\n", stderr: "" };
      if (args[1] === "io") {
        writeFileSync(args[args.length - 1], PNG);
        return { stdout: "", stderr: "" };
      }
      return { stdout: "ok", stderr: "" };
    };
  }

  it("builds, installs and launches a Flutter app from a container path", async () => {
    const host = mkdtempSync(join(tmpdir(), "sim-host-"));
    dirs.push(host);
    mkdirSync(join(host, "app/build/ios/iphonesimulator/Runner.app"), {
      recursive: true,
    });
    const log: string[][] = [];
    const handlers = createSimHandlers({
      env: {
        SIM_MCP_PATH_MAP: `/projects=/host/projects,/Volumes/KINGSTON/Mandalaapp=${host}`,
        FLUTTER_BIN: "flutter",
      },
      run: async (cmd, args, options) => {
        if (cmd === "flutter") expect(options.cwd).toBe(join(host, "app"));
        return fakeRun(log)(cmd, args);
      },
    });
    const result = await handlers.flutter_run_ios({
      project: "/Volumes/KINGSTON/Mandalaapp/app",
      flavor: "dev",
    });
    expect(result.content[0].text).toContain("com.example.app");
    const flat = log.map((entry) => entry.join(" "));
    expect(flat).toContain(
      "flutter build ios --simulator --debug --flavor dev",
    );
    expect(
      flat.some(
        (line) =>
          line.includes("simctl install AAA") && line.includes("Runner.app"),
      ),
    ).toBe(true);
    expect(flat).toContain(
      "xcrun simctl launch --terminate-running-process AAA com.example.app",
    );
  });

  it("starts a Flutter hot run and sends reload, restart and stop commands", async () => {
    const host = mkdtempSync(join(tmpdir(), "sim-host-"));
    dirs.push(host);
    mkdirSync(join(host, "app"), { recursive: true });
    writeFileSync(join(host, "app/pubspec.yaml"), "name: sample\n");
    const child = new EventEmitter() as EventEmitter & {
      pid: number;
      stdin: { writable: boolean; destroyed: boolean; write: ReturnType<typeof vi.fn> };
      stdout: EventEmitter;
      stderr: EventEmitter;
      exitCode: number | null;
      kill: ReturnType<typeof vi.fn>;
    };
    child.pid = 1234;
    child.stdin = { writable: true, destroyed: false, write: vi.fn() };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.exitCode = null;
    child.kill = vi.fn();
    const spawn = vi.fn(() => child);
    const handlers = createSimHandlers({
      env: { SIM_MCP_PATH_MAP: `/projects=${host}`, FLUTTER_BIN: "flutter" },
      spawn,
    });
    const started = await handlers.flutter_hot_run({
      project: "/projects/app",
      device: "AAA",
      watch: false,
    });
    const run = JSON.parse(started.content[0].text);
    expect(run.run_id).toMatch(/^hot-/);
    expect(spawn).toHaveBeenCalledWith(
      "flutter",
      ["run", "-d", "AAA"],
      expect.objectContaining({ cwd: join(host, "app") }),
    );

    await handlers.flutter_hot_reload({ run_id: run.run_id });
    await handlers.flutter_hot_restart({ run_id: run.run_id });
    await handlers.flutter_hot_stop({ run_id: run.run_id });
    expect(child.stdin.write.mock.calls.map((call) => call[0])).toEqual([
      "r\n",
      "R\n",
      "q\n",
    ]);
    expect(child.kill).toHaveBeenCalled();
  });

  it("returns a screenshot as image content", async () => {
    const handlers = createSimHandlers({ env: {}, run: fakeRun([]) });
    const shot = await handlers.sim_screenshot({});
    expect(shot.content[0]).toMatchObject({
      type: "image",
      mimeType: "image/png",
    });
    expect(Buffer.from(shot.content[0].data, "base64")).toEqual(PNG);
  });

  it("keeps independent original PNGs and metadata in the host's shared projects folder", async () => {
    const host = mkdtempSync(join(tmpdir(), "sim-host-"));
    dirs.push(host);
    const handlers = createSimHandlers({
      env: { SIM_MCP_PATH_MAP: `/projects=${host}` },
      run: fakeRun([]),
    });

    const shots = await Promise.all([
      handlers.sim_screenshot({ save: true }),
      handlers.sim_screenshot({ save: true }),
    ]);

    const paths = shots.map(({ content }) => JSON.parse(content[1].text));
    expect(paths[0].path).not.toBe(paths[1].path);
    for (const shot of paths) {
      expect(shot).toMatchObject({
        platform: "ios",
        deviceId: "AAA",
        width: 1,
        height: 1,
      });
      expect(shot.path).toMatch(/^\/projects\/\.openhands-captures\//);
      expect(readFileSync(shot.path.replace("/projects", host))).toEqual(PNG);
      expect(
        JSON.parse(
          readFileSync(shot.metadataPath.replace("/projects", host), "utf8"),
        ),
      ).toEqual(shot);
    }
  });

  it("compares shared originals and refuses paths that resolve outside the workspace", async () => {
    const host = mkdtempSync(join(tmpdir(), "sim-host-"));
    const external = mkdtempSync(join(tmpdir(), "sim-external-"));
    dirs.push(host, external);
    writeFileSync(join(host, "reference.png"), PNG);
    writeFileSync(join(host, "actual.png"), PNG);
    writeFileSync(join(external, "private.png"), PNG);
    symlinkSync(join(external, "private.png"), join(host, "escape.png"));
    let calls = 0;
    const handlers = createSimHandlers({
      env: {
        SIM_MCP_PATH_MAP: `/projects=${host}`,
        SIM_MCP_PIXEL_DIFF_BIN: "/fake/pixel-diff",
      },
      run: async (cmd, args) => {
        expect(cmd).toBe("/fake/pixel-diff");
        calls++;
        expect(args[3]).toBe("0");
        writeFileSync(args[2], PNG);
        return {
          stdout: '{"width":1,"height":1,"changedPixels":0,"percentChanged":0}',
        };
      },
    });

    const compared = await handlers.pixel_compare({
      reference: "/projects/reference.png",
      actual: "/projects/actual.png",
    });
    const result = JSON.parse(compared.content[1].text);
    expect(result).toMatchObject({
      changedPixels: 0,
      percentChanged: 0,
      threshold: 0,
    });
    expect(readFileSync(result.path.replace("/projects", host))).toEqual(PNG);
    await expect(
      handlers.pixel_compare({
        reference: "/projects/escape.png",
        actual: "/projects/actual.png",
      }),
    ).rejects.toThrow(/fuera/);
    expect(calls).toBe(1);
  });

  it.skipIf(process.platform !== "darwin")(
    "locates a changed pixel and applies a per-channel tolerance without resizing",
    () => {
      const host = mkdtempSync(join(tmpdir(), "mobile-pixels-"));
      dirs.push(host);
      const engine = join(host, "pixel-diff");
      const reference = join(host, "reference.png");
      const actual = join(host, "actual.png");
      const diff = join(host, "diff.png");
      const small = join(host, "small.png");
      writeFileSync(
        reference,
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEUlEQVR4nGMQEZH7D8MMyBwAWr8HnwZbMdQAAAAASUVORK5CYII=",
          "base64",
        ),
      );
      writeFileSync(
        actual,
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAFklEQVR4nGMQEZH7LwPEIJpBBMoAYQBbZweni1XG4gAAAABJRU5ErkJggg==",
          "base64",
        ),
      );
      writeFileSync(small, PNG);
      execFileSync("xcrun", [
        "swiftc",
        "-O",
        "scripts/mobile-pixel-diff.swift",
        "-o",
        engine,
      ]);

      const compare = (path: string, threshold: number) =>
        JSON.parse(
          execFileSync(engine, [reference, path, diff, String(threshold)], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
          }),
        );
      expect(compare(actual, 7)).toMatchObject({
        width: 3,
        height: 2,
        totalPixels: 6,
        changedPixels: 1,
        bounds: { x: 1, y: 0, width: 1, height: 1 },
      });
      expect(compare(actual, 8)).toMatchObject({
        changedPixels: 0,
        bounds: null,
      });
      expect(() => compare(small, 0)).toThrow(/dimensiones distintas/);
    },
    30_000,
  );

  it("explains how to get AXe when it is missing", async () => {
    const handlers = createSimHandlers({
      env: {},
      run: async (cmd: string, args: string[]) => {
        if (cmd === "axe") throw new Error("spawn axe ENOENT");
        return fakeRun([])(cmd, args);
      },
    });
    await expect(
      handlers.sim_ui({ action: "tap", x: 10, y: 20 }),
    ).rejects.toThrow(/brew install/);
  });

  it("speaks MCP: initialize, tools/list, tools/call errors", async () => {
    const handlers = createSimHandlers({ env: {}, run: fakeRun([]) });
    const init = await handleSimMessage(
      { id: 1, method: "initialize", params: {} },
      handlers,
    );
    expect(init.result.serverInfo.name).toBe("simulator");
    const list = await handleSimMessage(
      { id: 2, method: "tools/list" },
      handlers,
    );
    expect(list.result.tools).toBe(SIM_TOOLS);
    const bad = await handleSimMessage(
      {
        id: 3,
        method: "tools/call",
        params: { name: "sim_appearance", arguments: { mode: "blue" } },
      },
      handlers,
    );
    expect(bad.result.isError).toBe(true);
    expect(
      await handleSimMessage({ method: "notifications/initialized" }, handlers),
    ).toBeNull();
  });
});
