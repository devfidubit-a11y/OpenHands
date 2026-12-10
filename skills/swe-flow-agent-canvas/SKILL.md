---
name: swe-flow-agent-canvas
description: >
  Repository-specific SWE flow for OpenHands Agent Canvas (React/TypeScript).
  Use when package.json is @openhands/agent-canvas, the repo has react-router,
  src/api/agent-server-adapter.ts or scripts/dev-with-automation.mjs.
triggers:
- /agent-canvas-flow
---

# Agent Canvas / TypeScript flow

## Detect
Use this flow when `package.json` is `@openhands/agent-canvas`, or the repo has `react-router.config.ts`, `src/api/agent-server-adapter.ts`, `tests/e2e/mock-llm` or `scripts/dev-with-automation.mjs`.

## Setup
Node >= 24. The repo pins npm 11.12.1 and exact dependency versions.
```bash
npm ci
npm --version
```
Do not use pnpm here.

## Frontend flow
1. Find the owning component, hook, store and design-system pattern.
2. Keep one owner/writer for durable state. Cover loading, empty, error, keyboard and responsive states.
3. Add focused Vitest tests; add Playwright only for user-visible flows.
4. Run typecheck, lint, focused tests and build.
5. `swe-qa-gate` + `swe-verifier`; `code-reviewer` for shared adapters or public contracts.

Commands:
```bash
npm run make-i18n
npx vitest run src/path/to/file.test.tsx
npm run typecheck
npx eslint src/path/to/file.tsx
npx prettier --check src/path/to/file.tsx
npm run build
npm run build:lib
```

## API/contract flow
Backend behaviour belongs to `OpenHands/software-agent-sdk`; Canvas only consumes the canonical contract through the TypeScript client. Do not reimplement Agent Server endpoints in Canvas.

1. Read `src/api/agent-server-adapter.ts` and `src/api/agent-server-compatibility.ts`.
2. Raise `compatibility.minimumAgentServer` in `config/defaults.json` when Canvas requires a new server field/endpoint.
3. Enumerate Local/Cloud, OpenHands/ACP, standard/planning/delegated, standalone/embedded consumers.
4. Extend the typed client instead of adding ad-hoc fetches.
5. Cover hydration, migration, create/update/delete/default/active transitions.

## E2E flow
Use the `e2e-testing` skill. Mock-LLM suites need `npm run build:app` first.
```bash
npm run test:e2e:mock-llm
npm run test:e2e:mock-llm:docker
npm run test:e2e:bind-policy
```
Never stop a running host stack to free ports; use isolated ports and a dedicated state directory.

## Repository skills to load
- `frontend-development`
- `frontend-api-contracts`
- `e2e-testing`
- `local-stack-runtime`
- `desktop-electron` (Electron changes)
- `verify-openhands` (read-only verification)
- `.agents/skills/custom-codereview-guide.md` (PR compliance)

## Release/deploy
Follow `.agents/skills/release.md` and the release workflow. Do not hand-edit release-please branches. Build with `npm run build` / `npm run build:docker`; publish only through the release workflow, never manually.

## Guardrails
- One worktree/branch per task; never commit to `main` directly.
- Do not stop the host stack for E2E.
- Do not add a dependency without the seven-day release-age policy.
- Do not modify `HUMAN:` PR sections.
