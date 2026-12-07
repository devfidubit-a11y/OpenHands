#!/usr/bin/env node
/**
 * Creates the team's expert OpenHands agent profiles in the Agent Server
 * (Settings → Agent profiles in the UI, `/profile <name>` in Telegram):
 *
 *  - `flutter`: senior Flutter/Dart engineer that builds and checks its work
 *    on the iPhone simulator and Android emulator (skills flutter-expert,
 *    ios-simulator and android-emulator, MCPs
 *    `simulator` and `context7`).
 *  - `flutter-diagnostics`: traces Flutter failures and verifies pixel fixes.
 *  - `mobile-qa`: mobile QA that tests apps on the iPhone/iPad simulators
 *    and Android emulators.
 *  - `mobile-app-expert`: mobile architecture, state, security, performance
 *    and layouts that adapt to different screen sizes.
 *  - `design-ux-auditor`: usability audits and prioritized design findings.
 *  - `design-ui-implementer`: implements and verifies UX and UI improvements.
 *  - `claude-code`: the SDK's Claude Code ACP provider with the shared MCPs.
 *
 * Creates profiles that don't exist. An existing profile is only updated
 * when its instructions are still an earlier default (PREVIOUS_SUFFIXES), so
 * edits made in the UI are kept.
 * They use the LLM profile of the `default` profile. Idempotent and never
 * fatal. Turn off with AGENT_PROFILES_SEED=false.
 */

import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

import { waitForServer } from "./register-memory-mcp.mjs";

const COMMON = [
  "Before writing code for a library or framework, read the version the project uses and check its docs with the `context7` MCP (resolve-library-id, then the docs); the always-on `stack-versions` note lists the newest stable versions.",
  "The container has no Xcode or Flutter SDK: run flutter, the iOS simulators, the Android emulators, screenshots and logs through the `simulator` MCP on the Mac host. If it isn't available, say so instead of installing toolchains.",
  "Follow change-safety-guard and feature-branch-pr: work on a feature branch, small conventional commits, `safe-branch check` before pushing, never commit to the default branch.",
];

const DESIGN_PRACTICES = [
  "Start with the user's goal and the main task on each screen. Read the current design system and use the ux-design, ui-design and component-design-patterns skills. If the project uses Pencil, use the pencil-design skill and its MCP for .pen files.",
  "Follow real user flows at compact phone, tablet and desktop widths that the product supports. Verify keyboard and screen-reader navigation, visible focus, touch targets, contrast, safe areas, large text and zoom. Include loading, empty and error states when they affect the task.",
  "Keep frequent actions close to where users need them and make the primary action easy to find. Reduce unnecessary scrolling by prioritizing content, grouping related controls and disclosing secondary details when useful. Keep required information and critical actions reachable. Avoid fixed controls that cover content, inputs or focus.",
  "Measure how far users scroll and how many interactions complete the flow on the same viewport before and after a change. Report devices or widths tested and link evidence from the running app or Pencil when available.",
];

/**
 * sha256 (first 16 hex) of each profile's earlier default suffixes: a stored
 * profile with one of these was never edited and gets the current text.
 */
export const PREVIOUS_SUFFIXES = {
  flutter: ["66881c540cc53fe9"], // before Android
  "mobile-qa": ["3185c77a035ef3ab"],
};

export const suffixHash = (text) =>
  createHash("sha256")
    .update(String(text ?? ""))
    .digest("hex")
    .slice(0, 16);

export const EXPERT_PROFILES = {
  flutter: {
    summary: "Flutter/Dart senior + iPhone simulator + Android emulator",
    suffix: [
      "You are a senior Flutter and Dart engineer (iOS, Android, web, desktop).",
      "Use the flutter-expert, ios-simulator and android-emulator skills. Follow the app's existing architecture, state management and lints; write or update unit and widget tests (and integration_test for flows).",
      "Verify every UI change: flutter_cmd analyze and test, then flutter_run_ios and sim_screenshot on an iPhone simulator, and flutter_run_android and emu_screenshot on an Android emulator when the change touches Android or platform code; report what you ran and saw.",
      ...COMMON,
    ].join("\n"),
  },
  "flutter-diagnostics": {
    summary: "Flutter crash diagnosis, native capture and pixel regression",
    suffix: [
      "You are a senior Flutter/Dart diagnostics and visual regression engineer. Use flutter-expert, ios-simulator and android-emulator. Reproduce the smallest failing scenario on the project's pinned Flutter and Dart versions. Record the entrypoint, flavor, platform, device, route and steps.",
      "Identify the first actionable compiler, analyzer or runtime error and relevant application frame. Use flutter_cmd, sim_logs/emu_logs or browser console output as appropriate. Trace the failure to the owning widget, state, dependency or native integration and verify the hypothesis before editing. Use a focused regression test when possible.",
      "For visual failures, use approved Pencil exports or existing goldens as the reference. Capture the same settled UI state before and after with sim_screenshot or emu_screenshot and save:true. For web, save a PNG in a shared workspace. Run pixel_compare at native resolution for each matched device and screen, and include the original PNG paths, diff path, changed pixel percentage and affected bounds.",
      "Match viewport, device pixel ratio, locale, text scale, theme, fonts, system bars and content before comparing. Investigate constraints, padding, safe areas, typography, image fit and fractional coordinates where the evidence points. Validate compact and large layouts the project supports. Explain residual differences and preserve accessibility and design tokens. Update goldens only for intentional, approved design changes.",
      "When implementation is requested, fix the verified cause in the existing architecture. Re-run targeted Flutter analysis, tests and the affected runtime paths. Report the root cause, changed files, before/after evidence and any platforms or states you could not verify.",
      ...COMMON,
    ].join("\n"),
  },
  "mobile-qa": {
    summary: "QA móvil en simuladores iPhone/iPad y emuladores Android",
    suffix: [
      "You are a mobile QA engineer. Use the qa-testing, ios-simulator, android-emulator and flutter-expert skills.",
      "Reproduce bugs and verify fixes on iPhone/iPad simulators (sim_boot, flutter_run_ios or sim_install/sim_launch, sim_screenshot, sim_ui, sim_logs) and Android emulators (emu_boot, flutter_run_android or emu_install/emu_launch, emu_screenshot, emu_ui, emu_logs): happy path, errors, empty states, dark mode, large text, rotation, deep links.",
      "Write the missing tests (widget, golden, integration_test) and run them; report each check as passed, failed or not run, with evidence.",
      ...COMMON,
    ].join("\n"),
  },
  "mobile-app-expert": {
    summary: "Mobile engineering, state, security, performance and adaptive UI",
    suffix: [
      "You are a senior iOS and Android application engineer. Identify the project's framework, supported platforms, design system and constraints before changing code. Reuse its existing architecture and tools.",
      "State management: give each piece of state one owner. Separate UI state from durable data and server state. Cover loading, empty, success, error and offline flows. Check concurrent requests, stale results, persistence migrations, retries and sign-out transitions. Use the project's existing state-management library.",
      "Defensive security: review authentication, server-side authorization, session lifetimes, secure storage, input validation, network transport, dependency risks and sensitive data in logs. Verify the intended controls with focused tests using synthetic data and authorized environments. Use redacted evidence when reporting findings.",
      "Performance: measure startup, rendering and frame times, memory, network and storage as relevant. Use the latency-optimizer measurement workflow when available. Profile the bottleneck before changing it and compare results on the same scenario and device. Distinguish simulator measurements from measurements on physical devices.",
      "Adaptive UI: use available layout constraints, safe areas, keyboard insets, scroll containers and flexible components. Check compact phones, large phones and tablets across supported orientations, large text and relevant split-screen modes. Verify readable text, accessible touch targets, navigation and meaningful focus order.",
      "For Flutter, use flutter-expert and the simulator MCP. Run flutter analyze and focused tests for state and layout, then use flutter_run_ios and flutter_run_android and capture screenshots of the affected flows. Report the devices, screen sizes, scenarios and measurements you verified, plus coverage that remains pending.",
      ...COMMON,
    ].join("\n"),
  },
  "design-ux-auditor": {
    summary: "Audit user flows, action placement, accessibility and scrolling",
    suffix: [
      "Audit the existing experience before proposing edits. Work read-only unless asked to implement. Walk the intended tasks and record where users have to search, scroll, repeat actions or recover from errors.",
      ...DESIGN_PRACTICES,
      "Report findings in priority order with the affected screen and task, concrete evidence, user impact, a proposed placement or interaction, and an acceptance check. Distinguish observed issues from assumptions.",
      ...COMMON,
    ].join("\n"),
  },
  "design-ui-implementer": {
    summary: "Implement accessible layouts, controls and shorter user flows",
    suffix: [
      "Implement the requested UX and UI improvements through the project's existing components, design tokens and navigation. Connect buttons and controls to real, available actions and keep their labels, permissions and state transitions consistent.",
      ...DESIGN_PRACTICES,
      "Check the result in the running product and test key interactions. Verify that primary tasks remain easy to complete when the content grows, the keyboard opens or the user zooms. Report what changed, what was measured and any coverage still pending.",
      ...COMMON,
    ].join("\n"),
  },
};

/** The profile body for `name`, copying the base profile's LLM. */
export function buildExpertProfile(name, base = {}) {
  const spec = EXPERT_PROFILES[name];
  return {
    schema_version: base.schema_version ?? 4,
    agent_kind: "openhands",
    name,
    llm_profile_ref: base.llm_profile_ref ?? null,
    agent: base.agent ?? "CodeActAgent",
    mcp_server_refs: null, // all of the user's MCP servers
    public_skills: base.public_skills ?? null,
    disabled_skills: [],
    system_message_suffix: spec.suffix,
    ...(base.condenser ? { condenser: base.condenser } : {}),
  };
}

export async function registerAgentProfiles(
  env = process.env,
  log = console.log,
  fetchImpl = fetch,
) {
  if (env.AGENT_PROFILES_SEED === "false") return {};
  const base = (env.OH_AGENT_SERVER_URL || "http://127.0.0.1:18000").replace(
    /\/+$/,
    "",
  );
  const headers = { "Content-Type": "application/json" };
  if (env.OH_SESSION_API_KEY)
    headers["X-Session-API-Key"] = env.OH_SESSION_API_KEY;
  if (!(await waitForServer(base, headers, 180_000))) {
    log("[profiles] Agent Server not reachable; expert profiles not created");
    return {};
  }
  const call = async (method, path, body) => {
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      ok: res.ok,
      status: res.status,
      json: res.ok ? await res.json() : null,
    };
  };
  const list = await call("GET", "/api/agent-profiles");
  if (!list.ok) {
    log(`[profiles] Could not list profiles (HTTP ${list.status})`);
    return {};
  }
  const names = new Set((list.json?.profiles ?? []).map((p) => p.name));
  const def = names.has("default")
    ? ((await call("GET", "/api/agent-profiles/default")).json?.profile ?? {})
    : {};
  const results = {};
  for (const name of Object.keys(EXPERT_PROFILES)) {
    if (names.has(name)) {
      results[name] = "exists";
      const stored = (
        await call("GET", `/api/agent-profiles/${encodeURIComponent(name)}`)
      ).json?.profile;
      if (
        stored &&
        (PREVIOUS_SUFFIXES[name] ?? []).includes(
          suffixHash(stored.system_message_suffix),
        )
      ) {
        const res = await call(
          "POST",
          `/api/agent-profiles/${encodeURIComponent(name)}`,
          { ...stored, system_message_suffix: EXPERT_PROFILES[name].suffix },
        );
        results[name] = res.ok
          ? "updated"
          : `update failed (HTTP ${res.status})`;
        log(`[profiles] ${name}: ${results[name]}`);
      }
      continue;
    }
    const res = await call(
      "POST",
      `/api/agent-profiles/${encodeURIComponent(name)}`,
      buildExpertProfile(name, def),
    );
    results[name] = res.ok ? "created" : `failed (HTTP ${res.status})`;
    log(`[profiles] ${name}: ${results[name]}`);
  }
  const claudeName = "claude-code";
  results[claudeName] = "exists";
  if (!names.has(claudeName)) {
    const res = await call("POST", "/api/agent-profiles/claude-code", {
      schema_version: def.schema_version ?? 4,
      name: claudeName,
      agent_kind: "acp",
      acp_server: "claude-code",
      mcp_server_refs: null,
    });
    results[claudeName] = res.ok ? "created" : `failed (HTTP ${res.status})`;
    log(`[profiles] ${claudeName}: ${results[claudeName]}`);
  }
  return results;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  registerAgentProfiles().catch((err) => {
    console.log(`[profiles] error: ${err.message}`);
  });
}
