---
name: agent-hierarchy
description: >
  Select the right level of the OpenHands agent hierarchy, split work into
  pending tasks, assign one owner per task, and choose the minimum specialist
  set for engineering, design, UI, UX, mobile, QA and browser work.
triggers:
- /agent-hierarchy
---

# Agent Hierarchy and Routing

Use this skill when a task needs more than one agent or when the user asks who
should do what. The goal is a small, clear tree, not a crowd of agents.

## Hierarchy

```text
default conversation
└── engineering-director          top-level plan, budget, task board, final sign-off
    ├── workspace-steward        folders, project records, owners/agents/skills
    ├── swe-orchestrator          optional read-only stack/flow plan
    ├── design-lead               design system, UI/UX quality, design reviews
    │   ├── design-ui-senior      visual UI, components, tokens, responsive, motion
    │   ├── design-ux-senior      research, flows, IA, usability, UX writing
    │   ├── design-color-senior   palette, semantic color, contrast, competitors
    │   ├── ui-senior             UI implementation in the existing codebase
    │   └── browser-senior        screenshots, visual and signed-in web checks
    └── delivery-lead             engineering delivery across domains
        ├── frontend-senior       React/Next/Vue/TS frontend
        ├── backend-senior        APIs, data, auth, jobs, integrations
        ├── mobile-architect      platform/framework decision
        ├── flutter-senior        Flutter/Dart
        ├── ios-senior            Swift/iOS
        ├── android-senior        Kotlin/Android
        ├── react-native-senior   React Native/Expo
        ├── mobile-qa-senior      device matrix and mobile evidence
        ├── code-reviewer         auth, payments, data, security, public contracts
        └── swe-verifier          independent verification
```

`swe-qa-gate` is the final acceptance gate. `thermo-nuclear-code-quality-review`
is for large structural diffs, new abstractions and files approaching 1k lines.

## Selection rules

- **Folder/project management**: `workspace-steward` manages `PROJECTS_DIR`,
  writes `AGENTS.md`/project metadata and assigns agents/skills; it does not
  implement product code.
- **Small, local, low risk**: director -> one specialist -> `swe-verifier`.
- **One domain**: director -> `delivery-lead` or `design-lead` -> one
  specialist -> `swe-verifier`.
- **Cross-domain**: director creates tasks for each domain, assigns leads, runs
  write work in separate worktrees, integrates, then runs contract and E2E
  checks.
- **UI only**: `design-lead` -> `design-ui-senior` for visual/component work;
  `ui-senior` for implementation in the existing design system.
- **UX only**: `design-lead` -> `design-ux-senior` for research, journey,
  information architecture, usability and copy; `design-ui-senior` only if the
  fix is visual.
- **UI + UX**: both, with the UX acceptance criteria fixed before UI work.
- **Color/brand**: `design-color-senior`; pair with `design-ui-senior` to apply
  tokens and `design-ux-senior` when meaning or accessibility changes.
- **Mobile**: `delivery-lead` -> `mobile-architect` for platform choice, then
  the platform specialist and `mobile-qa-senior`.
- **Browser proof**: `browser-senior`; BrowserOS first, built-in browser tools
  as fallback. Never ask it to enter passwords, OTP codes or card data.
- **Risk**: auth, payments, money, data, security or public API -> add
  `code-reviewer`.
- **Final**: every implementation task ends with `swe-verifier`; high-risk work
  also uses `swe-qa-gate`.

Do not spawn every agent. Select the minimum set that can produce and verify
the result. Do not let two agents write in the same worktree.

## Task assignment

Before delegating, create and assign a task on the shared board (see the
`agent-task-board` skill):

```bash
TASK="node /opt/agent-canvas/agent-task.mjs"
BOARD="${AGENT_TASK_BOARD:-$PWD/.agents_tmp/tasks.json}"
$TASK --board "$BOARD" add --title "Implement checkout empty state" \
  --owner design-ui-senior --parent T-0001 --priority P1
$TASK --board "$BOARD" assign T-0002 --owner design-ui-senior
```

Each delegation prompt must include:

- task ID and exact owner;
- repository and worktree path;
- user-visible acceptance criteria;
- files/contracts that must not change;
- commands to run and evidence to return;
- the board command to claim/close the task;
- the current handoff (`show T-0001 --json`) and any decisions already made.

The child claims the task, writes files only in its assigned worktree, runs the
checks, and returns a concise report with paths, commands, results and blockers.
The parent or verifier closes the task only with evidence.

## Switch criteria

Reassign or escalate when:

- the wrong stack or platform is detected;
- a task crosses a service, data, auth or money boundary;
- two tasks need the same file or worktree;
- a visual change cannot be verified in the running product;
- an agent reports a blocker twice without progress.

Record the reassignment and a new handoff as a board note; do not silently
duplicate the task. A switching agent starts from the board, `memory_search`,
`graph_report` and the handoff, not from a fresh exploration.
