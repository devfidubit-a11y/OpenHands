---
name: android-emulator
description: "Run and check apps on the Android emulators of the Mac host through the `simulator` MCP: list and boot AVDs, build and launch Flutter apps (flutter_run_android), install .apk files, take screenshots, read logcat, open deep links, switch dark mode, and tap/swipe/type. Use to verify a mobile UI change on Android, reproduce an Android bug, or run integration tests on an emulator."
---

# Android emulator (on the Mac host)

The agents run in a Linux container without the Android SDK, so the
emulators are reached through the `simulator` MCP, which runs on the Mac
(the same MCP as the iPhone simulators). Paths you pass can be container
paths under `/projects` or `/documents`. If the MCP or its `emu_*` tools are
missing, say so and stop: don't install the Android SDK in the container.

## Workflow

1. `emu_list`: AVDs on the Mac; ● is running (with its adb serial).
2. `emu_boot` an AVD by name (about 30 s cold). It runs headless by
   default: you see it through `emu_screenshot`, not a window.
3. Build and open the app:
   - Flutter: `flutter_run_android` with `project` (and `target`, `flavor`,
     `dart_defines`). It boots the first AVD if none is running. The first
     Gradle build takes a minute or more.
   - Native/other: build the `.apk`, then `emu_install` and `emu_launch`
     with its package name.
4. Check it: `emu_screenshot` after each important step; compare with the
   request or the design. Dark mode with `emu_appearance`, deep links with
   `emu_open_url`.
5. Interact: `emu_ui` `describe` lists the visible elements with their text
   or description and a tap center in screen pixels; `tap`/`swipe` use those
   pixels, `type` writes ASCII text into the focused field, `key` sends
   back/home/enter/delete/tab. Flutter widgets show up when they have
   semantics (buttons, text, `Semantics` labels).
6. Errors: `emu_logs` with `package` (only that app) or without it; Flutter
   prints with the tag `flutter`.
7. Integration tests: `flutter_cmd` with
   `["test", "integration_test", "-d", "<serial from emu_list>"]`.

## Rules

- Several agents may share an emulator: don't wipe data or delete AVDs, and
  don't shut down an emulator you didn't boot unless the user asks.
- Don't change the host's SDK, JDK or AVDs; report Gradle or SDK problems
  with the exact error and the fix you suggest.
- Report what you saw and what you could not check.
