# Agent hierarchy and shared task board

OpenHands now uses a three-level hierarchy. The top-level conversation talks to
the director; leads split work; specialists implement and verify.

```text
default conversation
└── engineering-director
    ├── workspace-steward (folders, project records, owners/agents/skills)
    ├── swe-orchestrator (optional read-only stack plan)
    ├── design-lead
    │   ├── design-ui-senior
    │   ├── design-ux-senior
    │   ├── design-color-senior
    │   ├── ui-senior
    │   └── browser-senior
    ├── delivery-lead
    │   ├── frontend-senior
    │   ├── backend-senior
    │   ├── mobile-architect
    │   ├── flutter-senior / ios-senior / android-senior / react-native-senior
    │   ├── mobile-qa-senior
    │   ├── code-reviewer
    │   └── swe-verifier
    └── swe-qa-gate
```

Small work stays small: one director task, one specialist, one verifier.

## Pending tasks

The shared board is `.agents_tmp/tasks.json` in the workspace. Parent agents
create tasks, leads assign one owner per task, children claim them and close
them with evidence.

```bash
TASK=/opt/agent-canvas/agent-task.mjs
BOARD="${AGENT_TASK_BOARD:-$PWD/.agents_tmp/tasks.json}"

node "$TASK" --board "$BOARD" add --title "Implement checkout state" \
  --owner design-ui-senior --parent T-0001 --priority P1

node "$TASK" --board "$BOARD" list --status pending
node "$TASK" --board "$BOARD" assign T-0002 --owner design-ui-senior
node "$TASK" --board "$BOARD" claim T-0002 --owner design-ui-senior
node "$TASK" --board "$BOARD" done T-0002 --evidence "vitest 42 passed; screenshot checked"
```

Use `--board /absolute/path/tasks.json` when parent and children use different
worktrees. The board is the source of truth for pending work; chat history is
not. Before switching agent, compacting or stopping, write a board `handoff`
with files, decisions, test state, blockers and the next step. The next agent
reads it instead of starting over.

## Routing rules

- UI visual work: `design-ui-senior`; UX research and flows:
  `design-ux-senior`; palettes: `design-color-senior`.
- Existing design-system implementation: `ui-senior` or `frontend-senior`.
- Folder/project organization: `workspace-steward`; it works only inside
  `PROJECTS_DIR`, writes each project's `AGENTS.md` and board, and assigns the
  minimum agents/skills.
- Frontend/backend/data/infra: `delivery-lead` assigns the matching senior.
- Mobile: `mobile-architect` chooses the platform, then the platform specialist
  and `mobile-qa-senior`.
- Browser proof: `browser-senior`; BrowserOS first, built-in browser tools as
  fallback.
- Auth, payments, data, money, security or public APIs: add `code-reviewer`.
- Every implementation: `swe-verifier`; final acceptance: `swe-qa-gate`.

Parallel writes always use separate worktrees. Never let two writers share one
worktree.

## Related skills

- `agent-hierarchy`: full routing table and escalation rules.
- `agent-task-board`: board lifecycle and commands.
- `swe-orchestration`: stack/flow selection and minimum agent set.
