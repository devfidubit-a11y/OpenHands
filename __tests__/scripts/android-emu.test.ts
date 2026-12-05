// @ts-nocheck -- tests a plain-JS script: allowJs infers `= null` defaults as type null.
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  ANDROID_TOOLS,
  adbInputText,
  createAndroidHandlers,
  debugApkPath,
  parseAdbDevices,
  summarizeUiDump,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/android-emu.mjs";
import {
  SIM_TOOLS,
  createSimHandlers,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/sim-mcp.mjs";

const dirs: string[] = [];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQEZH7DwABzAFGTF68UQAAAABJRU5ErkJggg==",
  "base64",
);
const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), "emu-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("android-emu helpers", () => {
  it("parses adb devices", () => {
    expect(
      parseAdbDevices(
        "List of devices attached\nemulator-5554\tdevice\nemulator-5556\toffline\nR58M\tdevice\n\n",
      ),
    ).toEqual([
      { serial: "emulator-5554", state: "device" },
      { serial: "emulator-5556", state: "offline" },
    ]);
  });

  it("summarizes a uiautomator dump with tap centers", () => {
    const xml = `<?xml version='1.0'?><hierarchy>
      <node text="" resource-id="" class="android.widget.FrameLayout" clickable="false" bounds="[0,0][1080,2400]">
      <node text="" content-desc="You have pushed the button this many times:&#10;1" class="android.view.View" clickable="false" bounds="[0,1200][1080,1400]" />
      <node text="" content-desc="Increment" resource-id="com.x:id/fab" class="android.widget.Button" clickable="true" bounds="[890,2085][1038,2232]" />
      <node text="Hidden" class="android.view.View" clickable="false" bounds="[0,0][0,0]" />
      </node></hierarchy>`;
    expect(summarizeUiDump(xml).split("\n")).toEqual([
      '"You have pushed the button this many times: 1" · View · tap (540,1300)',
      '"Increment" · #fab · Button · clickable · tap (964,2159)',
    ]);
  });

  it("escapes text for adb input and refuses non-ASCII", () => {
    expect(adbInputText("hola mundo")).toBe("hola%smundo");
    expect(adbInputText("a&b;c")).toBe("a\\&b\\;c");
    expect(() => adbInputText("")).toThrow();
    expect(() => adbInputText("café")).toThrow(/ASCII/);
  });

  it("finds the debug apk, with or without flavor", () => {
    const dir = tmp();
    const out = join(dir, "build/app/outputs/flutter-apk");
    mkdirSync(out, { recursive: true });
    expect(() => debugApkPath(dir)).toThrow(/apk/);
    writeFileSync(join(out, "app-dev-debug.apk"), "");
    expect(debugApkPath(dir, "dev")).toBe(join(out, "app-dev-debug.apk"));
    writeFileSync(join(out, "app-debug.apk"), "");
    expect(debugApkPath(dir)).toBe(join(out, "app-debug.apk"));
  });

  it("is part of the simulator MCP", () => {
    const names = SIM_TOOLS.map((t) => t.name);
    for (const tool of ANDROID_TOOLS) expect(names).toContain(tool.name);
    const handlers = createSimHandlers({ env: {}, run: async () => ({}) });
    expect(typeof handlers.flutter_run_android).toBe("function");
    expect(typeof handlers.sim_list).toBe("function");
  });
});

/** A fake host: one AVD, adb answering like a real emulator. */
function fakeHost({ booted = true } = {}) {
  const sdk = tmp();
  mkdirSync(join(sdk, "build-tools/36.0.0"), { recursive: true });
  writeFileSync(join(sdk, "build-tools/36.0.0/aapt2"), "");
  const calls: string[][] = [];
  const spawned: string[][] = [];
  let up = booted;
  const run = async (cmd: string, args: string[], opts = {}) => {
    calls.push([cmd.replace(sdk, "$SDK"), ...args]);
    const line = args.join(" ");
    if (cmd.endsWith("emulator")) return { stdout: "pixel\n" };
    if (cmd.endsWith("aapt2")) return { stdout: "com.example.app\n" };
    if (cmd === "flutter") return { stdout: "✓ Built app-debug.apk" };
    if (line === "devices")
      return {
        stdout: `List of devices attached\n${up ? "emulator-5554\tdevice\n" : ""}`,
      };
    if (line.endsWith("emu avd name")) return { stdout: "pixel\r\nOK\r\n" };
    if (line.includes("getprop sys.boot_completed")) return { stdout: "1\n" };
    if (line.includes("exec-out screencap"))
      return {
        stdout: PNG,
        encoding: opts.encoding,
      };
    return { stdout: "" };
  };
  const spawn = (cmd: string, args: string[]) => {
    spawned.push([cmd.replace(sdk, "$SDK"), ...args]);
    up = true;
    return { unref() {}, on() {} };
  };
  return { sdk, calls, spawned, run, spawn };
}

describe("android-emu handlers", () => {
  const make = (host, extra = {}) =>
    createAndroidHandlers({
      env: { ANDROID_HOME: host.sdk },
      run: host.run,
      spawn: host.spawn,
      hostPath: (p: string) => p.replace("/projects", "/host"),
      sleep: async () => null,
      ...extra,
    });

  it("saves the emulator's original PNG through the simulator MCP", async () => {
    const host = fakeHost();
    const projects = tmp();
    const handlers = createSimHandlers({
      env: {
        ANDROID_HOME: host.sdk,
        SIM_MCP_PATH_MAP: `/projects=${projects}`,
      },
      run: host.run,
    });

    const shot = await handlers.emu_screenshot({ device: "pixel", save: true });
    const metadata = JSON.parse(shot.content[1].text);
    expect(metadata).toMatchObject({
      platform: "android",
      deviceId: "emulator-5554",
    });
    expect(readFileSync(metadata.path.replace("/projects", projects))).toEqual(
      PNG,
    );
  });

  it("lists AVDs and boots one headless", async () => {
    const host = fakeHost({ booted: false });
    const h = make(host);
    expect((await h.emu_list()).content[0].text).toBe("○ pixel");
    const out = await h.emu_boot({ avd: "pixel" });
    expect(out.content[0].text).toBe("pixel encendido · emulator-5554");
    expect(host.spawned[0]).toEqual([
      "$SDK/emulator/emulator",
      "-avd",
      "pixel",
      "-no-audio",
      "-no-boot-anim",
      "-no-window",
    ]);
    expect(
      host.calls.some((c) => c.join(" ").endsWith("hide_error_dialogs 1")),
    ).toBe(true);
    await expect(h.emu_boot({ avd: "nope" })).rejects.toThrow(/no existe/);
    expect((await h.emu_list()).content[0].text).toBe(
      "● pixel · emulator-5554 · device",
    );
  });

  it("screenshots, taps, types and refuses bad input", async () => {
    const host = fakeHost();
    const h = make(host);
    const shot = await h.emu_screenshot({});
    expect(shot.content[0]).toMatchObject({
      type: "image",
      mimeType: "image/png",
    });
    expect(host.calls.find((c) => c.includes("screencap"))).toEqual([
      "$SDK/platform-tools/adb",
      "-s",
      "emulator-5554",
      "exec-out",
      "screencap",
      "-p",
    ]);
    await h.emu_ui({ action: "tap", x: 964.4, y: 2159 });
    await h.emu_ui({ action: "type", text: "hi there" });
    await h.emu_ui({ action: "key", key: "back" });
    const shells = host.calls
      .filter((c) => c.includes("shell"))
      .map((c) => c.slice(4).join(" "));
    expect(shells).toEqual([
      "input tap 964 2159",
      "input text hi%sthere",
      "input keyevent KEYCODE_BACK",
    ]);
    await expect(h.emu_launch({ package: "x; rm -rf /" })).rejects.toThrow(
      /paquete/,
    );
    await expect(h.emu_open_url({ url: "x' ; reboot '" })).rejects.toThrow(
      /URL/,
    );
    await expect(h.emu_ui({ action: "key", key: "power" })).rejects.toThrow();
    await expect(h.emu_screenshot({ device: "other" })).rejects.toThrow(
      /emu_boot/,
    );
  });

  it("builds, installs and launches a Flutter app", async () => {
    const host = fakeHost();
    const project = tmp();
    const out = join(project, "build/app/outputs/flutter-apk");
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "app-debug.apk"), "");
    const h = make(host, {
      env: { ANDROID_HOME: host.sdk, JAVA_HOME: "/jdk" },
    });
    const res = await h.flutter_run_android({
      project,
      dart_defines: ["ENV=dev"],
    });
    expect(res.content[0].text).toMatch(
      /com\.example\.app instalada y abierta en pixel \(emulator-5554\)/,
    );
    const flutter = host.calls.find((c) => c[0] === "flutter");
    expect(flutter).toEqual([
      "flutter",
      "build",
      "apk",
      "--debug",
      "--dart-define=ENV=dev",
    ]);
    const adb = host.calls
      .filter((c) => c[0].endsWith("adb") && c.includes("-s"))
      .map((c) => c.slice(3).join(" "));
    expect(adb).toContain(`install -r ${join(out, "app-debug.apk")}`);
    expect(adb).toContain(
      "shell monkey -p com.example.app -c android.intent.category.LAUNCHER 1",
    );
  });

  it("uses the requested AVD instead of the running emulator", async () => {
    const host = fakeHost();
    const h = make(host);

    await expect(
      h.flutter_run_android({ project: tmp(), avd: "missing_pixel" }),
    ).rejects.toThrow('no existe el AVD "missing_pixel"');
    expect(host.calls.some(([command]) => command === "flutter")).toBe(false);
  });
});
