# Flutter agents, the iPhone simulator and the Android emulator

The agents run in a Linux container, where there is no Xcode, iOS Simulator
Android SDK or Flutter SDK. To work on mobile apps they use the `simulator`
MCP. It runs on the Mac, next to Xcode, the Android SDK and Flutter, and
drives the real iPhone simulators and Android emulators.

```
agent (container) ──MCP──▶ http://host.docker.internal:8932/mcp
                           scripts/pen-mcp-gateway.mjs   (stdio → HTTP, token)
                           └─ scripts/sim-mcp.mjs        (xcrun simctl, flutter, AXe)
                              └─ scripts/android-emu.mjs (emulator, adb)
```

## What the agents get

| Tool | What it does |
| --- | --- |
| `sim_list` | Simulators: name, iOS version, UDID, booted or not |
| `sim_boot` / `sim_shutdown` | Turn a simulator on (and open Simulator.app) or off |
| `flutter_run_ios` | `flutter build ios --simulator --debug` (with optional `target`, `flavor`, `dart_defines`), then install and launch the app |
| `flutter_cmd` | `pub`, `analyze`, `test` (with `integration_test -d <udid>` on the simulator), `build`, `clean`, `gen-l10n`, `doctor`, `devices`, `format`. `run` and `attach` are blocked because they are interactive. |
| `sim_screenshot` | PNG preview of the screen. Pass `save: true` to retain the original on the Mac. |
| `sim_install` / `sim_launch` / `sim_terminate` | Any `.app` bundle, by path or bundle id |
| `sim_open_url` | Deep links and URLs |
| `sim_appearance` | Light or dark mode |
| `sim_logs` | Recent logs; use process `Runner` for a Flutter app |
| `sim_ui` | `describe` (accessibility tree), `tap`, `swipe`, `type`. Needs [AXe](https://github.com/cameroncooke/AXe) on the Mac. |

Android, through the same MCP:

| Tool | What it does |
| --- | --- |
| `emu_list` | AVDs and which are running (adb serial) |
| `emu_boot` / `emu_shutdown` | Start an AVD and wait for Android to boot (about 30 s), or stop it |
| `flutter_run_android` | Build, install and launch the app. Use `device` with an AVD name or adb serial, or pass the AVD name in `avd` with `device` omitted. With neither, use the first running emulator or boot the first AVD. Optional build arguments are `target`, `flavor` and `dart_defines`. |
| `flutter_hot_run` | Start `flutter run -d <device>` for an iOS simulator or Android emulator and keep it running. With `watch: true` (default), edits under `lib/`, `assets/` and `pubspec.yaml` trigger hot reload (`r`) or hot restart (`R`). Pass `project`, `device` (UDID/name or Android serial), optional `target`/`flavor`/`dart_defines`. |
| `flutter_hot_reload` / `flutter_hot_restart` / `flutter_hot_status` / `flutter_hot_stop` | Manual reload/restart, recent output/status, and stop the active `flutter run`. A `run_id` is optional when only one run is active. |
| `emu_screenshot` | PNG preview of the screen. Pass `save: true` to retain the original on the Mac. |
| `emu_install` / `emu_launch` / `emu_terminate` | Any `.apk`, by path or package name |
| `emu_open_url` | Deep links and URLs |
| `emu_appearance` | Light or dark mode |
| `emu_logs` | Recent logcat lines, optionally one app's only |
| `emu_ui` | `describe` (visible elements with a tap center in pixels), `tap`, `swipe`, `type` (ASCII), `key` (back, home, enter…) |

Emulators run headless by default (`-no-window`): the agents see them through
screenshots, and it needs no GPU or Qt. Set `EMU_WINDOW=1` in `docker/.env`
and reinstall the gateway to open the emulator window instead.

The MCP maps `/projects/...` and `/documents/...` to the host folders from
`PROJECTS_DIR` and `DOCUMENTS_DIR`. Add other mounted workspaces with
`SIM_MCP_EXTRA_PATH_MAP` in `docker/.env`. Use comma-separated `container=host`
pairs and run the gateway installer again. For example, with the Kingston
drive mounted in Canvas:

```dotenv
SIM_MCP_EXTRA_PATH_MAP=/Volumes/KINGSTON/Mandalaapp=/Volumes/KINGSTON/Mandalaapp
```

### Saved screenshots and pixel comparisons

1. Capture the screen with `sim_screenshot` or `emu_screenshot` and
   `{"save": true}`. The reply includes a preview and the path of the
   original PNG at device resolution. Each capture has its own directory
   in `/projects/.openhands-captures/` and a JSON file with its device,
   dimensions and timestamp. On the Mac these files are under
   `.openhands-captures` inside the folder configured by `PROJECTS_DIR`.
2. Put the approved design PNG, a previous capture, or a browser PNG in a
   shared folder. Align its size, crop, and system bars to the target and
   compare the same state, scale, fonts and appearance.
3. Call `pixel_compare` with the PNG paths in `reference` and `actual`.
   The result contains the count and percentage of changed pixels, their
   bounding rectangle from the top left, and paths to the heatmap and
   its JSON report. Inputs with different dimensions return an error.
   `threshold` defaults to zero and permits a per-channel delta from 0 to
   255 after conversion to premultiplied sRGB with alpha. The heatmap
   marks changed pixels in pink.

Captures stay in the local shared folder until removed. The Mac gateway
compiles the comparator from source during installation using Xcode's Swift
compiler. Reinstall the gateway to add the tool to an existing setup.

### Hot reload on the iPhone simulator or Android emulator

For day-to-day Flutter changes, use the hot-run tools instead of rebuilding and
reinstalling on every edit:

1. Boot the target: `sim_boot` with an iPhone/iPad name, or `emu_boot` with an
   AVD name. A booted simulator opens Simulator.app on the Mac; Android opens a
   window when `EMU_WINDOW=1`, otherwise it runs headless and you verify with
   screenshots.
2. Start the app once:

   ```text
   flutter_hot_run {
     "project": "/projects/my_app",
     "device": "<simulator UDID or Android serial>",
     "watch": true
   }
   ```

3. Edit Dart files. The watcher debounces and sends `r` to Flutter; asset or
   `pubspec.yaml` changes send `R`. `flutter_hot_status` shows the latest
   `Reloaded N of M libraries` output.
4. Verify with `sim_screenshot` or `emu_screenshot`; use `sim_ui`/`emu_ui` for
   taps and `sim_logs`/`emu_logs` for errors.
5. Stop with `flutter_hot_stop`. The app and the watcher are terminated; the
   simulator/emulator stays running.

The native simulator/emulator window is on the Mac, not inside the OpenHands
web UI. OpenHands sees it through screenshots while the agent edits and hot
reloads. For a live preview inside the browser, use the Flutter Web development
server below; the native iOS/Android window cannot be embedded in Canvas
without a separate VNC/streaming layer.

### Flutter Web in the Mac browser

When Flutter runs **inside the Canvas container**, start its development server
with `flutter run -d web-server --web-hostname 0.0.0.0 --web-port 8765`. Append
`compose.flutter-web.yml` to the active `COMPOSE_FILE` in `docker/.env`.
From `docker/`, run `docker compose up -d --no-deps memory flutter-web`.
Open [the Flutter preview](http://127.0.0.1:8765/) on the Mac while the
development server is running. Both browsers use the live preview in Canvas.
The override publishes the memory API on host port 8766 by default. Set
`MEMORY_API_PORT` to an available port other than 8765 to override it.

### Expert agents

- **Agent profiles** (Agent Canvas → Settings → Agent profiles, or
  `/profile flutter` in Telegram). They are created on startup if they don't
  exist; edits you make in the UI are kept.
  - `flutter`: a senior Flutter/Dart engineer. It follows the app's
    architecture and writes tests. It checks every change with
    `flutter analyze`, the tests, `flutter_run_ios` and a screenshot, and on
    Android (`flutter_run_android`) when the change touches it.
  - `flutter-diagnostics`: reproduces build and runtime errors, traces their
    source, and verifies visual fixes with saved originals, pixel diffs and
    focused Flutter tests.
  - `mobile-qa`: a mobile QA tester. It reproduces bugs and verifies fixes
    on the iPhone simulators and Android emulators: happy path, errors,
    dark mode, large text and deep links.
  - `mobile-app-expert`: a mobile engineering profile for app architecture,
    state ownership, defensive security, performance and adaptive layouts.
- **Skills** for every agent, Claude Code included: `flutter-expert`,
  `ios-simulator` and `android-emulator`.
- **Telegram**:
  - `/movil <task>`, for example "/movil arregla el overflow del login y
    compruébalo en el iPhone 17".
  - `@movil` joins the council, for example `/consejo flutter, ux: …`.

## Setup (once, on the Mac)

1. Requirements: Xcode with the iOS simulators, and Flutter in your `PATH`.
   Set `SIM_MCP_FLUTTER_BIN` in `docker/.env` to the absolute path to the
   project-compatible Flutter executable to select a specific SDK.
   For Android: an Android SDK with `platform-tools`, `emulator`,
   `build-tools` and at least one AVD, plus a JDK 17+. The installer finds
   them in `ANDROID_HOME` / `JAVA_HOME` (in `docker/.env` or your shell),
   then in `flutter config` (`--android-sdk`, `--jdk-dir`), then in
   `~/Library/Android/sdk` and `/usr/libexec/java_home`. Check with
   `flutter doctor`. AXe is optional; it enables taps on iOS:

   ```bash
   brew install cameroncooke/axe/axe
   ```

2. In `docker/.env`:

   ```
   SIM_MCP_URL=http://host.docker.internal:8932/mcp
   SIM_MCP_TOKEN=<openssl rand -hex 24>
   ```

3. Install the gateway as a LaunchAgent. It starts at login and restarts on
   failure; its log is `~/Library/Logs/sim-mcp-gateway.log`. Run the
   installer again after installing AXe or moving Flutter, the Android SDK
   or the JDK. It prints the SDK and JDK it found.

   ```bash
   scripts/install-sim-mcp-gateway.sh
   ```

4. Recreate the container so the `simulator` MCP is registered for all
   agents:

   ```bash
   cd docker && docker compose --env-file .env up -d --force-recreate agent-canvas
   ```

`scripts/install-sim-mcp-gateway.sh uninstall` removes the gateway.

## Security

- The gateway listens on `127.0.0.1` only and requires the bearer token.
- Flutter only runs inside the shared folders, and only the allowed
  subcommands are accepted. Arguments are passed straight to the program,
  never to a shell.
- Agents are told not to erase or reset simulators, not to wipe emulators
  or delete AVDs, and not to change Xcode, the Android SDK, certificates or
  signing.
- Android input goes through `adb shell`: package names, URLs, keys and
  text are validated or escaped before they reach the device shell.
