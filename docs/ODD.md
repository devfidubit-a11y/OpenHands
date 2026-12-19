# ODD in OpenHands

ODD here means **Outcome-Driven Development**: the unit of work is a verified
outcome, not a list of activities. The agent defines what will be true when the
work is done, how a command or observation will prove it, and the smallest path
to that proof.

## Artifacts

```text
docs/odd/<task-slug>/
  OUTCOME.md     # one-sentence outcome, users, non-goals, constraints, budget
  GATES.md       # executable checks with pass/fail conditions
  RUNLOG.md      # append-only: step, command, observation, decision, cost
  EVIDENCE/      # logs, screenshots, benchmark output, test reports
```

## Status

| Status    | Meaning                                                     |
| --------- | ----------------------------------------------------------- |
| `PASS`    | Every required gate passed; evidence is saved.              |
| `FAIL`    | At least one gate fails and the cause is known.             |
| `BLOCKED` | A human decision, credential or external system is missing. |
| `LIMIT`   | Step, time or cost budget was exhausted before passing.     |

## Profiles

- **`odd-engineer`** — full skills, all MCP servers and normal tools,
  DeepSeek v4.1 Flash 1214. Defines OUTCOME/GATES, runs gates after each
  change, keeps the run log and stops on PASS/FAIL/BLOCKED/LIMIT.
- **`mini-bash-engineer`** — the deliberately minimal variant: terminal, file
  editor and task tracker, no MCP servers, only the `mini-bash` and `odd`
  skills, DeepSeek v4.1 Flash 1214. One independent bash command per step,
  linear history, no subagents or browsers. Best for well-scoped bug fixes and
  benchmark-style tasks.

Both profiles load the `odd` skill; the mini profile also loads `mini-bash`.

### Lean context

The default installation exposes hundreds of skills. Loading every skill into
each conversation adds tens of thousands of prompt tokens before the first
command. The ODD/mini profiles therefore disable every skill except their
explicit keep set:

- `mini-bash-engineer`: `mini-bash`, `odd`; no MCP servers.
- `odd-engineer`: `odd`, `design-brief`; only the `knowledge` MCP server.

This reduced a `pwd` conversation from roughly 37k prompt tokens per step to
about 8k, with the same PASS result. This lean context applies only to
`mini-bash-engineer`; `odd-engineer` and every existing expert, general and
design profile keep their full skill and MCP set. The mini-swe workflow is
additive: it does not remove capabilities from the other agents.

**Do not lower `reasoning_effort` or set OpenRouter provider routing for this
model in this stack.** Tested on 2026-12-16: `medium`/`low` and
`provider.sort` caused the agent to stop emitting native tool calls and loop
through condensation. The working configuration is `reasoning_effort: high`,
default OpenRouter routing, and a smaller tool/skill surface instead.

## What we borrowed from mini-SWE-agent

mini-SWE-agent (<https://mini-swe-agent.com/latest/>) makes a strong case for a
tiny scaffold. We took the parts that improve reliability and token use without
giving up OpenHands' workspace, MCP and UI capabilities.

| mini-SWE-agent feature                 | OpenHands adaptation                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bash-only, no special tools            | `mini-bash-engineer` is terminal-first and tells the agent not to add tools/subagents. The file editor/task tracker remain available for editing and finishing. |
| Linear history / trajectory = messages | ODD requires an append-only `RUNLOG.md`; OpenHands events remain the source of truth.                                                                           |
| Independent `subprocess.run` actions   | Commands must be self-contained (`cd repo && ...`); no hidden shell state.                                                                                      |
| Step, cost and wall-time limits        | ODD records explicit budgets; conversation `max_iterations`/`max_budget_per_run` enforce them. Stop status `LIMIT`.                                             |
| Model-agnostic loop                    | DeepSeek v4.1 Flash 1214 is the default for ODD/mini profiles; the prompts use plain bash and test output, not model-specific tool tricks.                      |
| Small context and fast startup         | Minimal profile surface and a linear run log. No orchestration for small tasks.                                                                                 |
| Environment abstraction                | OpenHands already supports local and Docker workspaces; the same ODD artifacts travel with the workspace.                                                       |
| Inspector/output files                 | ODD's `RUNLOG.md` + `EVIDENCE/` are the inspectable output; links are required in the final answer.                                                             |
| Benchmark/gate orientation             | ODD gates are executable and pass/fail; `PASS` requires evidence, not a narrative.                                                                              |

## What we deliberately did not copy

- **No tool-calling at all.** OpenHands' tool calling gives us file editing,
  task tracking and MCP; the mini profile still keeps the surface small.
- **No stateful shell** is a good default for sandboxing, but some OpenHands
  workflows need a terminal session. The rule is "self-contained commands";
  the agent can still use the terminal tool.
- **UI/design and large refactors** need the richer profiles, design briefs and
  verification agents. mini-bash is not the right tool for those.

## Usage

1. Select `odd-engineer` for a task with a clear external outcome.
2. Select `mini-bash-engineer` when a single bash loop and a small context are
   enough.
3. Ask the agent to write `OUTCOME.md` and `GATES.md` before implementation.
4. Require it to run the gates and link `RUNLOG.md`/`EVIDENCE/` in the answer.

Example:

> Use the `odd` skill. Define the outcome and two executable gates for the
> login bug, with a 10-step / 10-minute budget. Do not implement yet.

## Reference

- mini-SWE-agent overview: <https://mini-swe-agent.com/latest/>
- Control flow: <https://mini-swe-agent.com/latest/advanced/control_flow/>
- Output files: <https://mini-swe-agent.com/latest/usage/output_files/>
