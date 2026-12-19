---
name: mini-bash
description: >
  Minimal bash-only agent loop inspired by mini-SWE-agent: one independent
  terminal command per step, linear history, no subagents or rich tools,
  explicit step/time/cost budgets. Use for well-scoped bug fixes, benchmark
  tasks and small repos; pair it with the odd skill for gates and evidence.
triggers:
  - /mini-bash
---

# Mini Bash Agent

This is the smallest useful loop: think, run one bash command, observe, repeat.
No stateful shell, no tool-calling tricks, no orchestration. The point is a
small context, a model-agnostic loop and a trajectory you can replay.

## Rules

- Use **one terminal command per step**. Make it self-contained:
  `cd /projects/repo && pytest -q`, not `cd` in one step and `pytest` in the
  next.
- Keep a **linear RUNLOG**: step number, exact command, exit code, relevant
  output and the next decision. The trajectory and the log should match.
- Do not spawn subagents or add browsers/editors unless the task cannot be
  done with bash. If it needs UI, design or multi-file visual verification,
  switch to the appropriate specialist profile.
- Start with the smallest read-only command that proves the current state
  (`ls`, `git status`, `grep`, `pytest --collect-only`).
- Prefer `rg`, `sed`, `git`, language test runners and `curl` over writing a
  new script. Use a script only when it is the smallest reproducible check.
- Set budgets: max steps (e.g. 20), wall-clock time (e.g. 10 min) and cost.
  Stop at `PASS`, `FAIL`, `BLOCKED` or `LIMIT`; do not loop forever.
- Report the exact command and output for every claim. If a command was not
  run, say so.

## When to use

- A well-scoped bug fix with a reproducible test.
- A benchmark-style task with a clear gate.
- A small repository where a single shell loop is enough.
- A baseline you want to compare against a richer agent.

## When not to use

- UI/UX or visual design work.
- Large refactors that need planning, multiple agents or code review.
- Tasks that need browser state, screenshots or specialized MCP tools.
- Anything where a single bash command cannot observe the outcome.

## Relationship to ODD

mini-bash is the execution loop; `odd` is the contract. Define the outcome and
gates first, then use mini-bash to move the failing gate to passing. The run log
is the evidence trail.
