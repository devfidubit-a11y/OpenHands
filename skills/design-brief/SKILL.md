---
name: design-brief
description: >
  Write and maintain the design brief that every UI/UX change must have before
  implementation: problem, users/jobs, goals, metrics, constraints, flows,
  screen/state inventory, visual direction, references, decisions and evidence.
  Use for any new screen, redesign, component or UX flow.
triggers:
  - /design-brief
---

# Design Brief

Every design change starts and ends with a brief. The brief is the source of
truth for the problem, the decisions and the evidence; code follows it.

## Mandatory rule

Before writing UI code:

1. Create or update the project's brief at `docs/design-brief.md` (or
   `.agents/design-brief.md` when the project keeps agent docs there).
2. Copy the structure from `docs/DESIGN-BRIEF-TEMPLATE.md`. If the project
   has no template, copy it from `/documents/Expertos/DESIGN-BRIEF-TEMPLATE.md`
   (or ask for the team template).
3. If the user asked for an implementation, write the brief first, then state
   the assumptions you are making. Do not block on a perfect sign-off when the
   request is clear; do block on unresolved scope that changes the design.
4. Link the brief in the PR/commit or final answer. Keep it updated when a
   decision changes; do not append a diary.

## Brief contents

- Context and problem: current behaviour, pain, why now, owner.
- Users and jobs: primary/secondary users, job to be done, workaround.
- Goals and non-goals: at most three measurable goals.
- Success metrics: baseline, target and how each is measured.
- Constraints: brand, tokens/components, platforms, accessibility, performance,
  content/localization, security/privacy.
- IA and flows: entry points, primary flow, secondary flows, empty/loading/
  error/success/recovery states.
- Screen/state inventory: every screen, purpose, primary action, states and
  viewports (390/768/1440).
- Visual direction: hierarchy, type, semantic color, surfaces, motion.
- References and anti-references: what to borrow and what not to copy.
- Decisions and evidence: date, decision, rationale, screenshot/selector/metric.
- Approval and remaining risks.

## Quality bar

- One primary action per screen; one accent; no generic AI look.
- Every state in the inventory has a screenshot or an explicit "not verified".
- Metrics are numeric or clearly qualitative; no adjectives as evidence.
- Accessibility is part of the brief (keyboard, focus, contrast, reduced
  motion), not a later checklist.
- The brief is short: 1-3 pages of decisions, not a novel.

## Verification

- Walk the flow in the running product at 390x844, 768x1024 and 1440x900.
- Capture default, empty, error and success states when they change.
- Record the selector, viewport, computed contrast/rect and screenshot path.
- Compare before/after on the same state and viewport.

## Anti-patterns

- Implementing first and writing a brief afterwards.
- A brief that lists features but not users, jobs or metrics.
- Copying a reference without saying what is borrowed.
- Claiming "it looks good" without a screenshot or measurement.
- Letting the brief drift from the shipped UI.
