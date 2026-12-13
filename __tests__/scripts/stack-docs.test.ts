// @ts-nocheck -- tests a plain-JS script: allowJs infers `= null` defaults as type null.
import { describe, expect, it, vi } from "vitest";

import {
  STACK_KEYS,
  buildStackNote,
  changedStacks,
  fetchVersions,
  formatVersionsMessage,
  selectStacks,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/stack-docs-lib.mjs";
import {
  RELEASE_HISTORY,
  queueReleases,
} from "../../scripts/stack-release-history.mjs";
import {
  buildBrowserosMcpServer,
  buildContext7Server,
  buildSimMcpServer,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/register-dev-mcps.mjs";
import {
  EXPERT_PROFILES,
  MODEL_PROFILES,
  MODEL_SPECIALIST_PROFILES,
  MOBILE_SPECIALIST_PROFILES,
  PREVIOUS_SUFFIXES,
  buildExpertProfile,
  buildModelProfile,
  registerAgentProfiles,
  suffixHash,
  // @ts-expect-error -- plain ESM script without type declarations
} from "../../scripts/register-agent-profiles.mjs";

const FEEDS: Record<string, string> = {
  "https://storage.googleapis.com/flutter_infra_release/releases/releases_macos.json":
    JSON.stringify({
      current_release: { stable: "h1" },
      releases: [
        { hash: "h0", version: "3.49.0" },
        {
          hash: "h1",
          version: "3.50.1",
          dart_sdk_version: "3.14.0",
          release_date: "2026-11-20T00:00:00Z",
        },
      ],
    }),
  "https://endoflife.date/api/v1/products/nodejs/": JSON.stringify({
    result: {
      releases: [
        {
          name: "27",
          isLts: false,
          isEol: false,
          latest: { name: "27.1.0", date: "2026-11-01" },
        },
        {
          name: "26",
          isLts: true,
          isEol: false,
          latest: { name: "26.13.1", date: "2026-11-11" },
        },
      ],
    },
  }),
  "https://storage.googleapis.com/dart-archive/channels/stable/release/latest/VERSION":
    JSON.stringify({
      version: "3.14.2",
      date: "2026-12-01",
    }),
  "https://registry.npmjs.org/next/latest": JSON.stringify({
    version: "16.4.6",
  }),
  "https://registry.npmjs.org/@nestjs/core/latest": JSON.stringify({
    version: "12.6.3",
  }),
  "https://endoflife.date/api/v1/products/python/": JSON.stringify({
    result: {
      releases: [
        {
          name: "3.15",
          isEol: false,
          latest: { name: "3.15.2", date: "2026-10-25" },
        },
      ],
    },
  }),
  "https://static.rust-lang.org/dist/channel-rust-stable.toml":
    'date = "2026-11-12"\n[pkg.cargo]\nversion = "0.101.0 (x)"\n[pkg.rust]\nversion = "1.100.0 (3acc 2026-11-05)"\n',
  "https://go.dev/dl/?mode=json": JSON.stringify([
    { version: "go1.27.4", stable: true },
  ]),
  "https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/releases-index.json":
    JSON.stringify({
      "releases-index": [
        {
          "channel-version": "11.0",
          "latest-release": "11.0.0",
          "support-phase": "active",
          "release-type": "sts",
        },
        {
          "channel-version": "10.0",
          "latest-release": "10.0.15",
          "support-phase": "active",
          "release-type": "lts",
        },
      ],
    }),
  "https://github.com/llvm/llvm-project/releases.atom": `<feed>
      <entry><id>tag:github.com,2008:Repository/42/llvmorg-24.0.0-rc1</id></entry>
      <entry><id>tag:github.com,2008:Repository/42/llvmorg-23.1.6</id><updated>2026-11-17T00:00:00Z</updated></entry>
      <entry><id>tag:github.com,2008:Repository/42/llvmorg-23.1.5</id></entry>
    </feed>`,
  "https://registry.npmjs.org/typescript/latest": JSON.stringify({
    version: "7.0.2",
  }),
  "https://raw.githubusercontent.com/tc39/proposals/main/finished-proposals.md":
    "| a | 2025 |\n| b | 2026 |\n| c | 2099 |\n",
  "https://api.adoptium.net/v3/info/available_releases": JSON.stringify({
    most_recent_lts: 25,
    most_recent_feature_release: 27,
  }),
};
const get = async (url: string) => {
  if (!(url in FEEDS)) throw new Error(`HTTP 404 ${url}`);
  return FEEDS[url];
};

describe("stack docs watcher", () => {
  it("reads every stack's latest stable version from its feed", async () => {
    const { versions, errors } = await fetchVersions(STACK_KEYS, get);
    expect(errors).toEqual({});
    expect(versions.flutter).toMatchObject({
      version: "3.50.1",
      detail: "Dart 3.14.0",
    });
    expect(versions.dart.version).toBe("3.14.2");
    expect(versions.node).toMatchObject({
      version: "26.13.1",
      detail: "LTS · current 27.1.0",
    });
    expect(versions.python.docs).toEqual([
      "https://docs.python.org/3/whatsnew/3.15.html",
    ]);
    expect(versions.rust.version).toBe("1.100.0");
    expect(versions.go).toMatchObject({
      version: "1.27.4",
      docs: ["https://go.dev/doc/go1.27"],
    });
    expect(versions.csharp.detail).toBe("C# 15 · LTS .NET 10.0.15");
    expect(versions.cpp.version).toBe("23.1.6");
    expect(versions.javascript.detail).toBe("TypeScript · ECMAScript 2026");
    expect(versions.java).toMatchObject({ version: "27", detail: "LTS 25" });
    expect(versions.nestjs.docs[0]).toContain("/v12.6.3");
  });

  it("replays distinct LLVM releases across a restart without adding a prerelease", async () => {
    const state: Record<string, any> = {
      versions: { cpp: { version: "23.1.4" } },
    };
    const { versions } = await fetchVersions(["cpp"], get);
    const history = await RELEASE_HISTORY.cpp(async (url) => {
      if (url.endsWith("?page=1"))
        return '<a href="/llvm/llvm-project/releases/tag/llvmorg-23.1.4">LLVM 23.1.4</a>';
      return get(url);
    }, "23.1.4");

    queueReleases(state, "cpp", versions.cpp, history);
    const restored = JSON.parse(JSON.stringify(state));
    restored.releaseFeeds.cpp.pending.splice(0, 1);
    queueReleases(restored, "cpp", versions.cpp, history);

    expect(history.map((release) => release.version)).toEqual([
      "23.1.6",
      "23.1.5",
      "23.1.4",
    ]);
    expect(
      restored.releaseFeeds.cpp.pending.map((release) => release.version),
    ).toEqual(["23.1.5"]);
  });

  it("keeps pending docs and records new releases on older supported lines", () => {
    const previous = { version: "3.15.2", docs: ["https://example.com/3152"] };
    const maintenance = {
      version: "3.14.10",
      docs: ["https://example.com/31410"],
    };
    const state = {};

    queueReleases(state, "python", previous, [previous]);
    queueReleases(state, "python", previous, [maintenance, previous]);
    queueReleases(state, "python", previous, [maintenance]);

    expect(state.releaseFeeds.python.pending).toEqual([previous, maintenance]);
  });

  it("keeps the last known version when a feed fails", async () => {
    const previous = { go: { version: "1.27.3" } };
    const { versions, errors } = await fetchVersions(
      ["go"],
      async () => {
        throw new Error("down");
      },
      previous,
    );
    expect(errors.go).toBe("down");
    expect(versions.go.version).toBe("1.27.3");
  });

  it("detects changes and selects stacks", () => {
    expect(
      changedStacks(
        { go: { version: "1.27.3" }, rust: { version: "1.100.0" } },
        {
          go: { version: "1.27.4" },
          rust: { version: "1.100.0" },
          java: { version: "27" },
        },
      ),
    ).toEqual(["go", "java"]);
    expect(selectStacks("Flutter, go, cobol")).toEqual(["flutter", "go"]);
    expect(selectStacks("")).toEqual(STACK_KEYS);
  });

  it("writes the always-on note and the Telegram summary", async () => {
    const { versions } = await fetchVersions(STACK_KEYS, get);
    const note = buildStackNote(versions, {
      checkedAt: new Date("2026-11-26T10:00:00Z"),
    });
    expect(note).toContain(
      "| Flutter / Dart | 3.50.1 | Dart 3.14.0 | 2026-11-20 |",
    );
    expect(note).toContain("context7");
    expect(note).toContain("pubspec.lock");
    expect(buildStackNote(versions, { context7: false })).not.toContain(
      "context7",
    );
    const message = formatVersionsMessage({
      versions,
      checkedAt: "2026-11-26T10:00:00Z",
      changes: [
        {
          stack: "go",
          from: "1.27.3",
          to: "1.27.4",
          at: "2026-11-25T00:00:00Z",
        },
      ],
    });
    expect(message).toContain("• Go: 1.27.4");
    expect(message).toContain("2026-11-25 Go: 1.27.3 → 1.27.4");
    expect(formatVersionsMessage(null)).toContain("Aún no");
  });
});

describe("dev MCPs and expert profiles", () => {
  it("builds Context7, simulator and BrowserOS MCP entries", () => {
    expect(buildContext7Server({})).toMatchObject({
      url: "https://mcp.context7.com/mcp",
      transport: "http",
    });
    expect(buildContext7Server({}).auth).toBeUndefined();
    expect(buildContext7Server({ CONTEXT7_API_KEY: "k" }).auth).toEqual({
      strategy: "bearer",
      value: "k",
    });
    const sim = buildSimMcpServer({
      SIM_MCP_URL: "http://h:8932/mcp",
      SIM_MCP_TOKEN: "t",
    });
    expect(sim).toMatchObject({
      url: "http://h:8932/mcp",
      auth: { strategy: "bearer", value: "t" },
    });
    expect(sim.timeout).toBeGreaterThanOrEqual(1_800_000);
    const browseros = buildBrowserosMcpServer({
      BROWSEROS_MCP_URL: "http://host.docker.internal:9200/mcp",
    });
    expect(browseros).toMatchObject({
      url: "http://host.docker.internal:9200/mcp",
      transport: "http",
    });
    expect(browseros.timeout).toBeGreaterThanOrEqual(120_000);
  });

  it("builds the expert profiles on the default profile's LLM", () => {
    expect(Object.keys(EXPERT_PROFILES)).toEqual([
      "flutter",
      "flutter-diagnostics",
      "mobile-qa",
      "mobile-app-expert",
      "design-ux-auditor",
      "design-ui-implementer",
      "qa-engineer",
      "performance-optimizer",
      "security-auditor",
    ]);
    const profile = buildExpertProfile("flutter", {
      llm_profile_ref: "claude-opus-5-5",
      public_skills: ["github"],
    });
    expect(profile).toMatchObject({
      agent_kind: "openhands",
      name: "flutter",
      llm_profile_ref: "claude-opus-5-5",
      mcp_server_refs: null,
      public_skills: ["github"],
    });
    expect(profile.system_message_suffix).toContain("flutter-expert");
    expect(profile.system_message_suffix).toContain("flutter_run_ios");
    expect(buildExpertProfile("mobile-qa").system_message_suffix).toContain(
      "sim_ui",
    );
    expect(profile.system_message_suffix).toContain("flutter_run_android");
    expect(
      buildExpertProfile(
        "qa-engineer",
        { llm_profile_ref: "base-model" },
        "verified-model",
      ).llm_profile_ref,
    ).toBe("verified-model");
    expect(buildExpertProfile("mobile-qa").system_message_suffix).toContain(
      "emu_ui",
    );
    expect(buildExpertProfile("qa-engineer").system_message_suffix).toContain(
      "failed, blocked or not run",
    );
    expect(
      buildExpertProfile("performance-optimizer").system_message_suffix,
    ).toContain("before/after distributions");
    expect(
      buildExpertProfile("security-auditor").system_message_suffix,
    ).toContain("tenant and role isolation");
    for (const role of [
      "qa-engineer",
      "performance-optimizer",
      "security-auditor",
    ]) {
      expect(buildExpertProfile(role).system_message_suffix).toContain(
        "memory_learn",
      );
    }
  });

  it("updates only unedited legacy specialist profiles", async () => {
    PREVIOUS_SUFFIXES["qa-engineer"].push(suffixHash("legacy specialist text"));
    const posted: string[] = [];
    const stored = {
      "qa-engineer": {
        name: "qa-engineer",
        system_message_suffix: "legacy specialist text",
      },
      "performance-optimizer": {
        name: "performance-optimizer",
        system_message_suffix:
          "You are a senior performance engineer. This profile was edited by a person and must stay.",
      },
    };
    const fetchImpl = async (
      url: string,
      init: { method?: string; body?: string } = {},
    ) => {
      const path = new URL(url).pathname;
      const json = (body: unknown) => ({
        ok: true,
        status: 200,
        json: async () => body,
      });
      if (path === "/api/agent-profiles") {
        return json({
          profiles: Object.keys(stored).map((name) => ({ name })),
        });
      }
      if (path === "/health" || path === "/api/health") return json({});
      const name = decodeURIComponent(path.split("/").pop());
      if (init.method === "POST") {
        posted.push(name);
        return json({});
      }
      return json({ profile: stored[name] });
    };
    vi.stubGlobal("fetch", fetchImpl);
    try {
      const results = await registerAgentProfiles(
        { OH_AGENT_SERVER_URL: "http://as" },
        () => null,
        fetchImpl,
      );
      expect(results["qa-engineer"]).toBe("updated");
      expect(results["performance-optimizer"]).toBe("exists");
      expect(posted).toContain("qa-engineer");
      expect(posted).not.toContain("performance-optimizer");
    } finally {
      vi.unstubAllGlobals();
      PREVIOUS_SUFFIXES["qa-engineer"].pop();
    }
  });

  it("updates stored profiles only while they are an earlier default", async () => {
    const posted: string[] = [];
    let claudeProfile: unknown;
    const stored = {
      flutter: { name: "flutter", system_message_suffix: "old default" },
      "mobile-qa": { name: "mobile-qa", system_message_suffix: "my edits" },
    };
    PREVIOUS_SUFFIXES.flutter.push(suffixHash("old default"));
    const fetchImpl = async (
      url: string,
      init: { method?: string; body?: string } = {},
    ) => {
      const path = new URL(url).pathname;
      const json = (body: unknown) => ({
        ok: true,
        status: 200,
        json: async () => body,
      });
      if (path === "/api/agent-profiles")
        return json({
          profiles: [{ name: "flutter" }, { name: "mobile-qa" }],
        });
      if (path === "/health" || path === "/api/health") return json({});
      const name = decodeURIComponent(path.split("/").pop());
      if (init.method === "POST") {
        posted.push(name);
        if (name === "claude-code") claudeProfile = JSON.parse(init.body!);
        return json({});
      }
      return json({ profile: stored[name] });
    };
    vi.stubGlobal("fetch", fetchImpl); // waitForServer uses the global fetch
    try {
      const results = await registerAgentProfiles(
        { OH_AGENT_SERVER_URL: "http://as" },
        () => null,
        fetchImpl,
      );
      expect(results).toEqual({
        flutter: "updated",
        "flutter-diagnostics": "created",
        "mobile-qa": "exists",
        "mobile-app-expert": "created",
        "design-ux-auditor": "created",
        "design-ui-implementer": "created",
        "qa-engineer": "created",
        "performance-optimizer": "created",
        "security-auditor": "created",
        "deepseek-v4.1-flash-1017": "created",
        "minimax-m4": "created",
        "minimax-m4-ui-senior": "created",
        "minimax-m4-frontend-senior": "created",
        "minimax-m4-backend-senior": "created",
        "minimax-m4-browser-senior": "created",
        "design-color-senior": "created",
        "engineering-director": "created",
        "delivery-lead": "created",
        "design-lead": "created",
        "design-ui-senior": "created",
        "design-ux-senior": "created",
        "workspace-steward": "created",
        "branch-commit-controller": "created",
        "minimax-m4-mobile-architect": "created",
        "minimax-m4-flutter-senior": "created",
        "minimax-m4-ios-senior": "created",
        "minimax-m4-android-senior": "created",
        "minimax-m4-react-native-senior": "created",
        "minimax-m4-mobile-qa": "created",
        "claude-code": "created",
      });
      expect(posted).toEqual([
        "flutter",
        "flutter-diagnostics",
        "mobile-app-expert",
        "design-ux-auditor",
        "design-ui-implementer",
        "qa-engineer",
        "performance-optimizer",
        "security-auditor",
        "deepseek-v4.1-flash-1017",
        "minimax-m4",
        "minimax-m4-ui-senior",
        "minimax-m4-frontend-senior",
        "minimax-m4-backend-senior",
        "minimax-m4-browser-senior",
        "design-color-senior",
        "engineering-director",
        "delivery-lead",
        "design-lead",
        "design-ui-senior",
        "design-ux-senior",
        "workspace-steward",
        "branch-commit-controller",
        "minimax-m4-mobile-architect",
        "minimax-m4-flutter-senior",
        "minimax-m4-ios-senior",
        "minimax-m4-android-senior",
        "minimax-m4-react-native-senior",
        "minimax-m4-mobile-qa",
        "claude-code",
      ]);
      expect(claudeProfile).toMatchObject({
        agent_kind: "acp",
        acp_server: "claude-code",
        mcp_server_refs: null,
      });
    } finally {
      vi.unstubAllGlobals();
      PREVIOUS_SUFFIXES.flutter.pop();
    }
  });
});

describe("model-specific agent profiles", () => {
  it("copies the default skills, tools and policy", () => {
    const profile = buildModelProfile(
      "minimax-m4",
      {
        schema_version: 4,
        agent_kind: "openhands",
        id: "default-id",
        name: "default",
        revision: 2,
        llm_profile_ref: "gpt-6.2-sol",
        public_skills: ["ponytail"],
        tools: [{ name: "task_tool_set" }],
        system_message_suffix: "orchestrate and verify",
      },
      "minimax-m4",
    );

    expect(profile).toMatchObject({
      schema_version: 4,
      agent_kind: "openhands",
      name: "minimax-m4",
      llm_profile_ref: "minimax-m4",
      public_skills: ["ponytail"],
      tools: [{ name: "task_tool_set" }],
      system_message_suffix: "orchestrate and verify",
    });
    expect(profile).not.toHaveProperty("id");
    expect(profile).not.toHaveProperty("revision");
    expect(Object.keys(MODEL_PROFILES)).toEqual([
      "deepseek-v4.1-flash-1017",
      "minimax-m4",
    ]);
    expect(Object.keys(MODEL_SPECIALIST_PROFILES)).toEqual([
      "minimax-m4-ui-senior",
      "minimax-m4-frontend-senior",
      "minimax-m4-backend-senior",
      "minimax-m4-browser-senior",
      "design-color-senior",
      "engineering-director",
      "delivery-lead",
      "design-lead",
      "design-ui-senior",
      "design-ux-senior",
      "workspace-steward",
      "branch-commit-controller",
    ]);
    expect(Object.keys(MOBILE_SPECIALIST_PROFILES)).toEqual([
      "minimax-m4-mobile-architect",
      "minimax-m4-flutter-senior",
      "minimax-m4-ios-senior",
      "minimax-m4-android-senior",
      "minimax-m4-react-native-senior",
      "minimax-m4-mobile-qa",
    ]);
    expect(
      buildModelProfile("minimax-m4-ui-senior", {}, "minimax-m4", "senior UI"),
    ).toMatchObject({
      name: "minimax-m4-ui-senior",
      llm_profile_ref: "minimax-m4",
      system_message_suffix: "senior UI",
    });
  });
});
