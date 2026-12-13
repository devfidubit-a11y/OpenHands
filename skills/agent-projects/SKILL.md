---
name: agent-projects
description: >
  Manage project folders and workspaces for the agent hierarchy: list, create,
  rename, move, archive or purge projects, assign one owner, agents and skills,
  and write each folder's AGENTS.md/task-board context. Use when the user asks
  to organize folders, create a new project, move a workspace, or decide which
  agents and skills a project needs.
triggers:
- /projects
---

# Project folders and agent/skill assignment

The filesystem under `/projects` is the source of truth. Each folder can carry
`.agents/project.json` with its owner, assigned agents, skills, status and task
board. The helper is:

```bash
PROJ="node /opt/agent-canvas/agent-projects.mjs"
```

If that file is absent:

```bash
PROJ="node scripts/agent-projects.mjs"
```

## Commands

```bash
$PROJ list
$PROJ show <name> --json
$PROJ create <name> --description "..." --owner engineering-director \
  --agents design-lead,frontend-senior --skills ui-design,qa-testing
$PROJ assign <name> --owner delivery-lead \
  --agents backend-senior,frontend-senior --skills swe-orchestration,qa-testing
$PROJ context <name> --text "# Project context\n..."
$PROJ context <name>
$PROJ rename <old> <new>
$PROJ move <name> --to /projects/group/name
$PROJ archive <name>
$PROJ purge <name> --confirm
```

## Rules

- Work only inside `PROJECTS_DIR` (default `/projects`). Never delete or move
  arbitrary host paths.
- New folders get `.agents/project.json` and `.agents_tmp/`; put the project's
  working context in `AGENTS.md`.
- One project has one accountable owner. Use the smallest agent/skill set.
- `assign` changes metadata; it does not launch agents. The director reads the
  project record and launches the owner/agents.
- Always use `archive` before `purge`. `purge` needs `--confirm` and must be
  explicitly requested by the user.
- After creating or assigning, create the root task with `agent-task-board`;
  each project keeps its own `.agents_tmp/tasks.json`.
- If the folder is a git repo, run `graphify hook install` and keep
  `graphify-out` excluded; memory and graph context are workspace-scoped.
