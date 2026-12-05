/**
 * Android emulator tools for the `simulator` MCP (scripts/sim-mcp.mjs), on
 * the macOS host: boot an AVD, build and launch a Flutter app, screenshots,
 * logs and UI taps through adb (docs/MOBILE.md).
 *
 * Env: ANDROID_HOME (or ANDROID_SDK_ROOT): the SDK with platform-tools/adb,
 * emulator/emulator and build-tools/<v>/aapt2. JAVA_HOME is only for Gradle
 * (Flutter also reads its own `flutter config --jdk-dir`). EMU_WINDOW=1 opens
 * the emulator window; by default it runs headless (-no-window), which needs
 * no GPU or Qt and still gives screenshots and input.
 */

import { spawn as defaultSpawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CAPTURE_PROPERTIES, imagePreview } from "./mobile-captures.mjs";

const MINUTE = 60_000;

export const ANDROID_TOOLS = [
  {
    name: "emu_list",
    description:
      "List the Android emulators (AVDs) on the Mac host and which are running (adb serial like emulator-5554).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "emu_boot",
    description:
      "Start an Android emulator by AVD name (from emu_list) and wait until Android has booted (about 30 s cold).",
    inputSchema: {
      type: "object",
      properties: { avd: { type: "string" } },
      required: ["avd"],
    },
  },
  {
    name: "emu_shutdown",
    description: "Stop a running emulator (AVD name or adb serial).",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string" } },
      required: ["device"],
    },
  },
  {
    name: "emu_screenshot",
    description:
      "PNG screenshot of an emulator screen (default: the running one). Set save:true to keep the original and receive its shared path.",
    inputSchema: { type: "object", properties: CAPTURE_PROPERTIES },
  },
  {
    name: "emu_install",
    description: "Install an .apk (path under the shared projects folder).",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string" }, apk_path: { type: "string" } },
      required: ["apk_path"],
    },
  },
  {
    name: "emu_launch",
    description: "Launch (relaunch) an installed app by package name.",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string" }, package: { type: "string" } },
      required: ["package"],
    },
  },
  {
    name: "emu_terminate",
    description: "Force-stop an app by package name.",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string" }, package: { type: "string" } },
      required: ["package"],
    },
  },
  {
    name: "emu_open_url",
    description: "Open a URL or deep link on the emulator.",
    inputSchema: {
      type: "object",
      properties: { device: { type: "string" }, url: { type: "string" } },
      required: ["url"],
    },
  },
  {
    name: "emu_appearance",
    description: "Switch the emulator to light or dark mode.",
    inputSchema: {
      type: "object",
      properties: {
        device: { type: "string" },
        mode: { type: "string", enum: ["light", "dark"] },
      },
      required: ["mode"],
    },
  },
  {
    name: "emu_logs",
    description:
      "Recent logcat lines (default 300), optionally only one app's package (Flutter prints with tag 'flutter').",
    inputSchema: {
      type: "object",
      properties: {
        device: { type: "string" },
        package: { type: "string" },
        lines: { type: "number" },
      },
    },
  },
  {
    name: "emu_ui",
    description:
      "Drive the UI: 'describe' (visible elements with text, id and tap center in screen pixels), 'tap' (x,y pixels), 'swipe' (x,y → x2,y2), 'type' (text into the focused field), 'key' (back, home, enter, delete, tab, menu).",
    inputSchema: {
      type: "object",
      properties: {
        device: { type: "string" },
        action: {
          type: "string",
          enum: ["describe", "tap", "swipe", "type", "key"],
        },
        x: { type: "number" },
        y: { type: "number" },
        x2: { type: "number" },
        y2: { type: "number" },
        text: { type: "string" },
        key: { type: "string" },
      },
      required: ["action"],
    },
  },
  {
    name: "flutter_run_android",
    description:
      "Build a Flutter project for Android (flutter build apk --debug), install it on an emulator and launch it. Select the emulator with device (AVD name or adb serial) or avd (AVD name). With neither, use the first running emulator or boot the first AVD. `project` is the app folder (container paths like /projects/app work). Takes a minute or more on the first build.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        device: { type: "string", description: "AVD name or adb serial" },
        avd: {
          type: "string",
          description: "AVD name when device is omitted",
        },
        target: { type: "string", description: "e.g. lib/main_dev.dart" },
        flavor: { type: "string" },
        dart_defines: { type: "array", items: { type: "string" } },
      },
      required: ["project"],
    },
  },
];

/** `adb devices` → running emulator serials. */
export function parseAdbDevices(stdout) {
  return String(stdout)
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([serial, state]) => /^emulator-\d+$/.test(serial ?? "") && state)
    .map(([serial, state]) => ({ serial, state }));
}

const decode = (value) =>
  String(value)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#10;/g, " ")
    .replace(/&amp;/g, "&");

/**
 * A uiautomator dump as one line per element that has text, a description or
 * an id, or can be tapped: `"text" · id · button · tap (x,y)`.
 */
export function summarizeUiDump(xml) {
  const lines = [];
  for (const [, attrs] of String(xml).matchAll(/<node\b([^>]*)>/g)) {
    const get = (name) => {
      const m = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs);
      return m ? decode(m[1]) : "";
    };
    const label = get("text") || get("content-desc");
    const id = get("resource-id").replace(/^[\w.]+:id\//, "");
    const clickable = get("clickable") === "true";
    if (!label && !id && !clickable) continue;
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(get("bounds"));
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    if (x2 <= x1 || y2 <= y1) continue;
    const kind = get("class").split(".").pop();
    lines.push(
      [
        label ? JSON.stringify(label) : null,
        id ? `#${id}` : null,
        kind,
        clickable ? "clickable" : null,
        `tap (${Math.round((x1 + x2) / 2)},${Math.round((y1 + y2) / 2)})`,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return lines.join("\n");
}

/** Text for `adb shell input text` (spaces as %s, shell characters escaped). */
export function adbInputText(value) {
  const s = String(value ?? "");
  if (!s) throw new Error("falta text");
  if (/[^\x20-\x7e]/.test(s))
    throw new Error(
      "adb solo escribe ASCII; para acentos o emojis pega el texto desde la app o usa un campo con valor por defecto",
    );
  return s.replace(/([\\'"`$&|;<>(){}[\]*?!#~])/g, "\\$1").replace(/ /g, "%s");
}

const KEYS = {
  back: "KEYCODE_BACK",
  home: "KEYCODE_HOME",
  enter: "KEYCODE_ENTER",
  delete: "KEYCODE_DEL",
  tab: "KEYCODE_TAB",
  menu: "KEYCODE_MENU",
  recents: "KEYCODE_APP_SWITCH",
};

const PACKAGE = /^[A-Za-z][\w]*(\.[A-Za-z_][\w]*)+$/;
const pkgName = (value) => {
  const s = String(value ?? "").trim();
  if (!PACKAGE.test(s)) throw new Error(`nombre de paquete no válido: ${s}`);
  return s;
};

/** The APK `flutter build apk --debug [--flavor f]` writes. */
export function debugApkPath(dir, flavor = null) {
  const out = join(dir, "build/app/outputs/flutter-apk");
  const want = flavor ? `app-${flavor}-debug.apk` : "app-debug.apk";
  if (existsSync(join(out, want))) return join(out, want);
  const any = existsSync(out)
    ? readdirSync(out).find((name) => name.endsWith("-debug.apk"))
    : null;
  if (!any) throw new Error(`no se encontró el .apk en ${out}`);
  return join(out, any);
}

/**
 * Tool handlers. `run(cmd, args, opts)` resolves {stdout, stderr} (stdout is
 * a Buffer with encoding "buffer"); `spawn` starts the emulator detached.
 */
export function createAndroidHandlers({
  env = process.env,
  run,
  spawn = defaultSpawn,
  hostPath,
  screenshot = async (png, { deviceLabel }) => ({
    content: [
      await imagePreview(png, run, false),
      { type: "text", text: deviceLabel },
    ],
  }),
  flutter = env.FLUTTER_BIN || "flutter",
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  bootTimeoutMs = 4 * MINUTE,
}) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || "";
  const tool = (rel, name) => (sdk ? join(sdk, rel) : name);
  const adbBin = tool("platform-tools/adb", "adb");
  const emulatorBin = tool("emulator/emulator", "emulator");
  const gradleEnv = env.JAVA_HOME ? { JAVA_HOME: env.JAVA_HOME } : {};

  const needSdk = (error) => {
    if (/ENOENT/.test(error.message))
      throw new Error(
        "no encuentro el SDK de Android en el Mac (ANDROID_HOME); reinstala el gateway con scripts/install-sim-mcp-gateway.sh",
      );
    throw error;
  };
  const adb = (args, opts) => run(adbBin, args, opts).catch(needSdk);
  const sh = (serial, args, opts) =>
    adb(["-s", serial, "shell", ...args], opts);

  async function avds() {
    const { stdout } = await run(emulatorBin, ["-list-avds"]).catch(needSdk);
    return String(stdout)
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s && !/^(INFO|WARNING|ERROR)\b/.test(s));
  }

  async function running() {
    const { stdout } = await adb(["devices"]);
    const list = parseAdbDevices(stdout);
    for (const d of list) {
      d.avd = await adb(["-s", d.serial, "emu", "avd", "name"])
        .then(({ stdout: out }) => String(out).split("\n")[0].trim())
        .catch(() => "");
    }
    return list;
  }

  /** A running emulator for an AVD name, a serial or nothing. */
  async function device(wanted) {
    const value = String(wanted ?? "").trim();
    const list = (await running()).filter((d) => d.state === "device");
    if (!value) {
      if (!list.length)
        throw new Error(
          "no hay emulador encendido; usa emu_boot con un nombre de emu_list",
        );
      return list[0];
    }
    const found = list.find((d) => d.serial === value || d.avd === value);
    if (!found)
      throw new Error(
        `el emulador "${value}" no está encendido; usa emu_boot (AVDs: emu_list)`,
      );
    return found;
  }

  async function waitBooted(serial) {
    const until = Date.now() + bootTimeoutMs;
    await adb(["-s", serial, "wait-for-device"], { timeout: bootTimeoutMs });
    while (Date.now() < until) {
      const { stdout } = await sh(serial, ["getprop", "sys.boot_completed"], {
        timeout: 15_000,
      }).catch(() => ({ stdout: "" }));
      if (String(stdout).trim() === "1") {
        // Headless emulators render in software; right after a cold boot the
        // launcher can be slow enough to raise "isn't responding" dialogs
        // that cover the app. Hide them (only affects this emulator).
        await sh(
          serial,
          ["settings", "put", "global", "hide_error_dialogs", "1"],
          {
            timeout: 15_000,
          },
        ).catch(() => null);
        return;
      }
      await sleep(2000);
    }
    throw new Error(
      `${serial} no terminó de arrancar en ${bootTimeoutMs / 1000}s`,
    );
  }

  async function boot(avd) {
    const name = String(avd ?? "").trim();
    const all = await avds();
    if (!all.includes(name))
      throw new Error(
        `no existe el AVD "${name}"; disponibles: ${all.join(", ") || "ninguno"}`,
      );
    const already = (await running()).find((d) => d.avd === name);
    if (already) {
      await waitBooted(already.serial);
      return { ...already, started: false };
    }
    const before = new Set((await running()).map((d) => d.serial));
    const args = ["-avd", name, "-no-audio", "-no-boot-anim"];
    if (env.EMU_WINDOW !== "1") args.push("-no-window");
    const child = spawn(emulatorBin, args, {
      detached: true,
      stdio: "ignore",
    });
    child.on?.("error", () => null);
    child.unref?.();
    const until = Date.now() + bootTimeoutMs;
    while (Date.now() < until) {
      const fresh = (await running()).find(
        (d) => !before.has(d.serial) || d.avd === name,
      );
      if (fresh) {
        await waitBooted(fresh.serial);
        return { ...fresh, avd: name, started: true };
      }
      await sleep(2000);
    }
    throw new Error(`el emulador ${name} no apareció en adb`);
  }

  async function packageOf(apk) {
    const tools = sdk ? join(sdk, "build-tools") : "";
    const versions = tools && existsSync(tools) ? readdirSync(tools) : [];
    versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of versions) {
      const aapt2 = join(tools, v, "aapt2");
      if (!existsSync(aapt2)) continue;
      const { stdout } = await run(aapt2, ["dump", "packagename", apk]);
      return pkgName(String(stdout).trim());
    }
    throw new Error("no encuentro aapt2 en build-tools del SDK de Android");
  }

  const launch = (serial, pkg) =>
    sh(serial, [
      "monkey",
      "-p",
      pkg,
      "-c",
      "android.intent.category.LAUNCHER",
      "1",
    ]);

  const label = (d) => `${d.avd || "emulador"} (${d.serial})`;

  return {
    async emu_list() {
      const [names, live] = await Promise.all([avds(), running()]);
      const lines = names.map((name) => {
        const d = live.find((x) => x.avd === name);
        return `${d ? "●" : "○"} ${name}${d ? ` · ${d.serial} · ${d.state}` : ""}`;
      });
      return {
        content: [
          { type: "text", text: lines.join("\n") || "No hay AVDs creados." },
        ],
      };
    },
    async emu_boot({ avd }) {
      const d = await boot(avd);
      return {
        content: [
          {
            type: "text",
            text: `${d.avd} ${d.started ? "encendido" : "ya estaba encendido"} · ${d.serial}`,
          },
        ],
      };
    },
    async emu_shutdown({ device: wanted }) {
      const d = await device(wanted);
      await adb(["-s", d.serial, "emu", "kill"]);
      return { content: [{ type: "text", text: `${label(d)} apagado` }] };
    },
    async emu_screenshot({ device: wanted, save } = {}) {
      const d = await device(wanted);
      const { stdout } = await adb(
        ["-s", d.serial, "exec-out", "screencap", "-p"],
        {
          encoding: "buffer",
        },
      );
      const png = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
      return screenshot(png, {
        save,
        platform: "android",
        deviceLabel: label(d),
        deviceId: d.serial,
      });
    },
    async emu_install({ device: wanted, apk_path }) {
      const d = await device(wanted);
      const apk = hostPath(apk_path);
      await adb(["-s", d.serial, "install", "-r", apk], {
        timeout: 5 * MINUTE,
      });
      return {
        content: [{ type: "text", text: `Instalado ${apk} en ${label(d)}` }],
      };
    },
    async emu_launch({ device: wanted, package: pkg }) {
      const d = await device(wanted);
      const name = pkgName(pkg);
      await sh(d.serial, ["am", "force-stop", name]);
      await launch(d.serial, name);
      return { content: [{ type: "text", text: `Lanzado ${name}` }] };
    },
    async emu_terminate({ device: wanted, package: pkg }) {
      const d = await device(wanted);
      const name = pkgName(pkg);
      await sh(d.serial, ["am", "force-stop", name]);
      return { content: [{ type: "text", text: `Detenido ${name}` }] };
    },
    async emu_open_url({ device: wanted, url }) {
      const d = await device(wanted);
      const value = String(url ?? "");
      if (!/^[a-z][\w+.-]*:[^\s'"`$\\]+$/i.test(value))
        throw new Error("URL no válida");
      await sh(d.serial, [
        "am",
        "start",
        "-a",
        "android.intent.action.VIEW",
        "-d",
        `'${value}'`,
      ]);
      return {
        content: [{ type: "text", text: `Abierto ${value} en ${label(d)}` }],
      };
    },
    async emu_appearance({ device: wanted, mode }) {
      if (!["light", "dark"].includes(mode))
        throw new Error("mode: light o dark");
      const d = await device(wanted);
      await sh(d.serial, [
        "cmd",
        "uimode",
        "night",
        mode === "dark" ? "yes" : "no",
      ]);
      return {
        content: [{ type: "text", text: `${label(d)} en modo ${mode}` }],
      };
    },
    async emu_logs({ device: wanted, package: pkg, lines = 300 } = {}) {
      const d = await device(wanted);
      const count = Math.min(Math.max(Number(lines) || 300, 20), 3000);
      const args = ["-s", d.serial, "logcat", "-d", "-t", String(count)];
      if (pkg) {
        const { stdout } = await sh(d.serial, ["pidof", pkgName(pkg)]).catch(
          () => ({ stdout: "" }),
        );
        const pid = String(stdout).trim().split(/\s+/)[0];
        if (!pid) throw new Error(`${pkg} no está en ejecución`);
        args.push(`--pid=${pid}`);
      }
      const { stdout } = await adb(args, { timeout: MINUTE });
      const s = String(stdout).trim();
      return {
        content: [
          {
            type: "text",
            text:
              (s.length > 12_000 ? `…${s.slice(-12_000)}` : s) || "Sin logs.",
          },
        ],
      };
    },
    async emu_ui({ device: wanted, action, x, y, x2, y2, text, key }) {
      const d = await device(wanted);
      const num = (v, name) => {
        if (!Number.isFinite(Number(v))) throw new Error(`falta ${name}`);
        return String(Math.round(Number(v)));
      };
      if (action === "describe") {
        const file = "/sdcard/openhands-ui.xml";
        await sh(d.serial, ["uiautomator", "dump", file], { timeout: MINUTE });
        const { stdout } = await sh(d.serial, ["cat", file]);
        await sh(d.serial, ["rm", "-f", file]).catch(() => null);
        const summary = summarizeUiDump(stdout);
        return {
          content: [
            {
              type: "text",
              text:
                summary ||
                "Sin elementos accesibles (en Flutter añade Semantics o usa emu_screenshot).",
            },
          ],
        };
      }
      let args;
      if (action === "tap") args = ["input", "tap", num(x, "x"), num(y, "y")];
      else if (action === "swipe")
        args = [
          "input",
          "swipe",
          num(x, "x"),
          num(y, "y"),
          num(x2, "x2"),
          num(y2, "y2"),
          "300",
        ];
      else if (action === "type") args = ["input", "text", adbInputText(text)];
      else if (action === "key") {
        const code = KEYS[String(key ?? "").toLowerCase()];
        if (!code) throw new Error(`key: ${Object.keys(KEYS).join(", ")}`);
        args = ["input", "keyevent", code];
      } else throw new Error("action: describe, tap, swipe, type o key");
      await sh(d.serial, args);
      return {
        content: [{ type: "text", text: `✓ ${action} en ${label(d)}` }],
      };
    },
    async flutter_run_android({
      project,
      device: wanted,
      avd: requestedAvd,
      target,
      flavor,
      dart_defines = [],
    }) {
      const dir = hostPath(project);
      let d;
      const value = String(wanted ?? requestedAvd ?? "").trim();
      const live = (await running()).filter((x) => x.state === "device");
      d = value
        ? live.find((x) => x.serial === value || x.avd === value)
        : live[0];
      if (!d) {
        const names = await avds();
        const avd = value && !/^emulator-\d+$/.test(value) ? value : names[0];
        if (!avd)
          throw new Error(
            "no hay AVDs; crea uno con avdmanager o Android Studio en el Mac",
          );
        d = await boot(avd);
      }
      const args = ["build", "apk", "--debug"];
      if (target) args.push("-t", String(target));
      if (flavor) args.push("--flavor", String(flavor));
      for (const define of dart_defines) args.push(`--dart-define=${define}`);
      const build = await run(flutter, args, {
        cwd: dir,
        timeout: 25 * MINUTE,
        env: gradleEnv,
      });
      const apk = debugApkPath(dir, flavor);
      const pkg = await packageOf(apk);
      await adb(["-s", d.serial, "install", "-r", apk], {
        timeout: 5 * MINUTE,
      });
      await sh(d.serial, ["am", "force-stop", pkg]);
      await launch(d.serial, pkg);
      const out = String(build.stdout).trim();
      return {
        content: [
          {
            type: "text",
            text: `App ${pkg} instalada y abierta en ${label(d)}.\n${out.length > 1500 ? `…${out.slice(-1500)}` : out}\nComprueba la pantalla con emu_screenshot.`,
          },
        ],
      };
    },
  };
}
