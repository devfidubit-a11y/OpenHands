---
name: jev-decision
description: >
  Use Jev (TypeSafe) for narrow typed decisions: choice, score and yes/no
  probabilities. Use it as a decision gate or router, never as the main chat
  model. Requires JEV_API_KEY.
triggers:
- jev
- decision
---

# Jev decision

Jev is a **System One decision model**, not a chat LLM. It reads structured
`state` and answers atomic typed questions. Keep the workflow, confirmation and
side effects in the agent or code.

## Setup

- `JEV_API_KEY` must be set in the environment or OpenHands secrets.
- Optional: `JEV_MODEL` (default `jev-latest`) and `JEV_API_URL`
  (default `https://api.typesafe.ai/v1/systemone`).
- Helper: `/opt/agent-canvas/jev-decide.mjs`.

## Payload

Write JSON with `state` and `questions`. Supported question types:

```json
{
  "state": {
    "ticket": "PDF export fails, but CSV works. Please refund this month."
  },
  "questions": {
    "team": {
      "type": "choice",
      "instructions": "Which team should handle the main issue in `ticket`?",
      "criteria": {
        "billing": "Charges and payments",
        "technical": "Broken product features",
        "other": "Neither"
      }
    },
    "impact": {
      "type": "score",
      "instructions": "How much does the reported bug affect functionality?",
      "criteria": [
        "Cosmetic only",
        "Feature broken; workaround available",
        "Work blocked; no workaround"
      ]
    },
    "refund": {
      "type": "noul",
      "instructions": "Does `ticket` explicitly request a refund?"
    }
  }
}
```

## Run

```bash
node /opt/agent-canvas/jev-decide.mjs --file /tmp/jev-decision.json
```

The helper prints the raw TypeSafe JSON. Read `answers.<name>.choice`,
`.score`, `.noul`, `.confidence` and `.probabilities`; do not guess the shape.

## Rules

- Ask one narrow judgment per question; use complete `instructions`; point at
  fields with backticked paths such as `` `ticket` ``.
- Combine answers in code and route on confidence. A `noul` near 0.5 is
  uncertainty, not medium intensity.
- Do not use Jev for open-ended writing or as the agent's main model.
- If the key is missing, tell the user which secret is needed; never print the
  key.
- To add a different decision provider (for example Klev), keep the same
  `state`/`questions` contract and point `JEV_API_URL`/`JEV_MODEL` at it only if
  it is API-compatible; otherwise add a dedicated adapter.
