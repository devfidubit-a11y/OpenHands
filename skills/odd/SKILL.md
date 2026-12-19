---
name: odd
description: >
  Outcome-Driven Development (ODD): define a verifiable outcome and executable
  gates before work, choose the smallest path to pass them, keep a linear
  inspectable run log, and stop on PASS, FAIL, BLOCKED or LIMIT. Use for
  agent work where evidence matters more than activity.
triggers:
  - /odd
---

# Outcome-Driven Development (ODD)

ODD changes the unit of work from "tasks completed" to "outcome verified".
Before writing code, define what will be true when the work is done and how a
command or observation will prove it. Then take the smallest path to that
proof.

## Artifacts

Create one folder per task:

```text
docs/odd/<task-slug>/
  OUTCOME.md     # one-sentence outcome, users, non-goals, constraints
  GATES.md       # executable checks with pass/fail criteria
  RUNLOG.md      # append-only: step, command, observation, decision, cost
  EVIDENCE/      # logs, screenshots, benchmark output, test reports
```

If the project already has a task folder, use it instead of creating a second
source of truth.

## Workflow

1. **Restate the outcome in one sentence.** It must be user-visible or
   externally observable, not an activity ("login works for a valid user and
   returns 200", not "work on login").
2. **Write gates.** Each gate is a command or observable check with a clear
   pass condition, e.g. `pytest -q` exit 0, HTTP 200 plus body contains
   `token`, p95 latency <= baseline, screenshot at 390 px shows the primary
   action. A gate that cannot fail is not a gate.
3. **Set budgets.** Max steps, wall-clock time, cost/tokens and scope. Record
   them in `OUTCOME.md`. Stop when a budget is exhausted.
4. **Minimal plan.** One active step at a time; the smallest change that can
   move a failing gate to passing. Do not refactor speculatively.
5. **Run the gates after each change.** Save the exact command, exit code and
   relevant output in `RUNLOG.md` and `EVIDENCE/`. Never claim a pass without
   the command output or observation.
6. **Stop.** Status is `PASS`, `FAIL` (gates still failing with a known cause),
   `BLOCKED` (missing access/decision) or `LIMIT` (budget). Report the status,
   gate results, evidence paths, budget usage and anything not verified.

## ODD status

| Status    | Meaning                                                      |
| --------- | ------------------------------------------------------------ |
| `PASS`    | Every required gate passed; evidence is saved.               |
| `FAIL`    | At least one gate fails and the cause is known.              |
| `BLOCKED` | A human decision, credential, or external system is missing. |
| `LIMIT`   | Step, time or cost budget was exhausted before passing.      |

## Examples of gates

- `pnpm test -- --runInBand` exits 0 and the summary reports 0 failures.
- `curl -fsS -o /tmp/out -w "%{http_code}" URL` returns 200 and `grep -q token /tmp/out`.
- `pytest tests/test_login.py -q` exits 0.
- `hyperfine --warmup 3 'cmd'` p95 is <= the recorded baseline.
- Playwright at 390x844: `getByRole("button", { name: "Save" })` is visible and
  the computed border equals the accent token.

## Anti-patterns

- A feature list or a plan presented as an outcome.
- Writing tests or gates after the implementation, then backfilling a pass.
- Tool maximalism: adding browsers, subagents or orchestration to a one-file
  bug fix.
- Hidden shell state or commands that only work after an unrecorded `cd`.
- Unbounded loops and "keep trying" without a step/cost/time limit.
- Reporting "done" from code inspection without running the gate.
- Refactoring everything while the failing gate is still red.

## Relation to mini-swe-agent

mini-swe-agent shows the value of a tiny scaffold: bash-only actions, a linear
history, independent commands and explicit limits. ODD keeps those properties
and adds the missing contract: a written outcome, executable gates and
evidence. For a well-scoped task, use the `mini-bash-engineer` profile with
this skill; for UI/design or cross-domain work, use a normal specialist and
still keep the ODD artifacts.
