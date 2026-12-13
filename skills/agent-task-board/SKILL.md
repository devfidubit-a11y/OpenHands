---
name: agent-task-board
description: >
  Shared, persistent task board for parent agents, leads and specialists. Use it
  to create pending tasks, assign an owner, claim a task, record dependencies,
  report progress and close tasks with evidence. Required for hierarchical
  delegation and for work that spans multiple agents or turns.
triggers:
- /task-board
---

# Agent Task Board

The board is one JSON file per workspace:

```text
.agents_tmp/tasks.json
```

Set `AGENT_TASK_BOARD` or pass `--board /absolute/path/tasks.json` when the
parent and children run in different workspaces or worktrees. The board is the
source of truth for pending work. Do not keep a parallel checklist in chat.

## Command

Use the image copy when it exists, otherwise the repository copy:

```bash
TASK="node /opt/agent-canvas/agent-task.mjs"
[ -f /opt/agent-canvas/agent-task.mjs ] || TASK="node scripts/agent-task.mjs"
BOARD="${AGENT_TASK_BOARD:-$PWD/.agents_tmp/tasks.json}"
$TASK --board "$BOARD" list --status pending
```

## Workflow

1. **Parent/director**: create one task for the outcome and one task per
   delegated unit. Set `--parent` for children, `--priority` P0-P3, and
   `--depends` when order matters.
2. **Lead**: read the board, assign each task to one specialist with
   `assign`, and state the exact deliverable in the prompt. Do not assign two
   writers to one task or one worktree.
3. **Specialist**: `claim` your assigned task with the exact owner name before
   changing code. Work only that task. If blocked, `update --status blocked`
   with a concrete note.
4. **Review**: put the task in `review` when the implementation is ready.
   A verifier reviews and either returns it to `in_progress` or closes it.
5. **Handoff**: before you switch agent, compact or stop, write one handoff
   note with files, decisions, commands, test state, blockers and the next
   step. The next agent reads `show T-0001 --json` and continues.
6. **Done**: only after checks pass:

```bash
$TASK --board "$BOARD" done T-0001 \
  --evidence "npm test: 1005 files / 12399 passed; lint: pass; commit: abc123"
```

Never mark done from a plan, a click, a screenshot alone or an unrun command.
Record the command and result. One task has one owner; a task may have several
dependants.

## Commands

```bash
$TASK --board "$BOARD" add --title "..." --description "..." \
  --owner design-lead --parent T-0001 --priority P1 --depends T-0002,T-0003
$TASK --board "$BOARD" list [--status pending|in_progress|blocked|review|done] \
  [--owner NAME] [--parent T-0001] [--json]
$TASK --board "$BOARD" next
$TASK --board "$BOARD" assign T-0002 --owner design-ui-senior
$TASK --board "$BOARD" claim T-0002 --owner design-ui-senior
$TASK --board "$BOARD" update T-0002 --status blocked --note "missing API contract"
$TASK --board "$BOARD" handoff T-0002 --text "files, decisions, next step, tests"
$TASK --board "$BOARD" update T-0002 --status review --note "screenshots attached"
$TASK --board "$BOARD" done T-0002 --evidence "vitest 42 passed; screenshot checked"
$TASK --board "$BOARD" show T-0002 --json
$TASK --board "$BOARD" tree
```

Rules:

- Keep titles short and verifiable.
- Use one board per project; do not create per-agent boards.
- Use `--json` when another tool or agent must parse the result.
- The board is not a lock: a task marked `in_progress` by one agent must not be
  claimed by another. Use worktrees for parallel writes.
