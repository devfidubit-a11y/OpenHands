---
name: swe-orchestration
description: >
  Choose the minimum agents, skills and verification flow for a software task.
  Detects backend/frontend/mobile/data/infra, the programming language, risk and
  parallelizability, then returns a concrete orchestration plan. Use before
  multi-agent work or when deciding whether a task needs one specialist or several.
triggers:
- /swe-plan
---

# SWE Orchestration

Use this skill to route a task. Do not load or use every skill by default. Select the smallest set that covers the task, then add independent verification.

## 1. Detect the stack

Read the repository root and manifests before choosing:

- Python: `pyproject.toml`, `requirements*.txt`, `Pipfile`, `manage.py`, `app.py`
- Node/TypeScript: `package.json`, `pnpm-lock.yaml`, `yarn.lock`, `tsconfig.json`
- Frontend: React, Next, Vue, Svelte, Angular, Tailwind, `src/components`, `src/routes`
- Go: `go.mod`; Rust: `Cargo.toml`; Ruby: `Gemfile`, `config/application.rb`
- Java/Kotlin: `pom.xml`, `build.gradle*`; C#: `*.csproj`, `*.sln`
- PHP: `composer.json`; Swift: `Package.swift`, `*.xcodeproj`
- Flutter/Dart: `pubspec.yaml`, `lib/`, `test/`
- Data: migrations, SQL, dbt, notebooks; Infra: Docker, Terraform, Helm, k8s, CI

Also read `AGENTS.md`, `README`, lint/test config and the files the task touches.

## 1b. Repository-specific flows

Detect the repository before choosing the generic flow:

- **Chatwoot / Rails / Dracma**: `Gemfile`, `.ruby-version`, `app/`, `spec/`, `enterprise/`, `dracma-support-agent/`, `pnpm-lock.yaml`. Load `swe-flow-chatwoot` and use its exact Rails/Vue/support-agent commands and Railway deployment rules.
- **OpenHands Agent Canvas / TypeScript**: `package.json` name `@openhands/agent-canvas`, `react-router.config.ts`, `src/api/agent-server-adapter.ts`, `tests/e2e/mock-llm`. Load `swe-flow-agent-canvas` and use its exact npm/Vitest/Playwright/build/release commands.
- **Other**: use the generic flows below.

## 1c. Hierarchy and pending tasks

Route through the smallest tree, not a crowd:

- `engineering-director` owns the root task, chooses the leads and signs off.
- `design-lead` owns UI, UX and color; it delegates to `design-ui-senior`,
  `design-ux-senior`, `design-color-senior`, `ui-senior` and `browser-senior`.
- `delivery-lead` owns frontend, backend, data, infra, mobile and QA; it
  delegates to the senior specialists and `swe-verifier`.
- Every delegated unit gets a task on the shared `agent-task-board` with one
  owner, priority and dependencies. The parent launches the owner; the child
  claims it; the verifier closes it with evidence.
- Small local work still uses one specialist and one task. Do not create lead
  tasks for work that one agent can finish.

Use `agent-hierarchy` for the full routing table and `agent-task-board` for the
board commands.

## 2. Classify the task

- **backend**: API, service, domain logic, database, auth, jobs, integrations
- **frontend**: UI, components, state, routing, styling, accessibility
- **mobile**: Flutter/React Native/Swift/Kotlin, simulators, platform behavior
- **data**: schema, migrations, ETL, analytics, vector memory
- **infra**: Docker, CI, deployment, observability, scaling
- **security**: authz, secrets, injection, SSRF, data exposure
- **performance**: latency, queries, bundle, rendering, memory
- **qa**: reproduce, test matrix, regression, acceptance criteria
- **docs**: README, ADR, wiki, release notes
- **mixed**: crosses two or more of the above

## 3. Choose the flow

### Backend
1. Trace the request path and data contract.
2. Reuse existing services, repositories and error handling.
3. Implement the smallest change with a focused test.
4. Run unit/integration tests, lint, typecheck and migrations.
5. Review security and data-loss paths.
6. `swe-qa-gate` + `swe-verifier`.

### Frontend
1. Find the existing component, token and design-system pattern.
2. Implement with the smallest component surface.
3. Check loading, empty, error, responsive, keyboard and screen-reader states.
4. Run component/E2E/a11y tests, lint, typecheck and visual checks.
5. `swe-qa-gate` + `swe-verifier`; `code-reviewer` for shared state or public UI contracts.

### Mobile
1. Identify the platform, state owner and navigation.
2. Implement and add widget/integration tests.
3. Run analyzer, tests and simulator/emulator checks.
4. Verify compact/large layouts, rotation, dark mode, large text and permissions.
5. `swe-qa-gate` + `swe-verifier`.

### Full-stack / mixed
1. Define the API/contract first.
2. Split front and back into parallel child conversations with `isolation: worktree`.
3. Integrate after both pass their own checks.
4. Run contract, E2E and end-to-end acceptance checks.
5. Use the full verification set only here or for high-risk changes.

### QA / security / performance
1. Reproduce or measure before editing.
2. Rank findings by impact and evidence.
3. Fix the root cause once; add a regression test.
4. Re-measure or re-run the same scenario.
5. `swe-qa-gate` decides pass/fail.

## 4. Language and tool matrix

Use the repository's own commands; these are defaults only.

| Stack | Agents | Core skills | Typical checks |
|---|---|---|---|
| Python backend | backend-senior, qa-engineer | code-quality-gate, qa-testing, security-audit | pytest, ruff, mypy, migrations |
| Node/TS backend | backend-senior, qa-engineer | code-quality-gate, qa-testing, security-audit | npm/pnpm test, eslint, tsc, contract tests |
| React/Next/Vue frontend | delivery-lead, frontend-senior, ui-senior, design-ui-implementer | component-design-patterns, ui-design, ux-design, impeccable | vitest/jest, playwright, eslint, tsc, a11y |
| Product UI / design system | design-lead, design-ui-senior, design-color-senior | ui-design, component-design-patterns, impeccable, aiux-better-* | running-product screenshots, viewport/a11y checks, visual tests |
| UX research / flows | design-lead, design-ux-senior | ux-design, aiux-user-research, aiux-usability-testing, aiux-customer-journey-map, aiux-ux-writing | journey/flow evidence, usability notes, acceptance criteria |
| Flutter/Dart | flutter-senior, mobile-qa-senior | flutter-expert, qa-testing | flutter analyze/test, simulator screenshots |
| Swift/iOS | ios-senior, mobile-qa-senior | ios-simulator, qa-testing | xcodebuild test, simulator checks |
| Kotlin/Android | android-senior, mobile-qa-senior | android-emulator, qa-testing | gradle test, emulator checks |
| React Native/Expo | react-native-senior, mobile-qa-senior | senior-frontend, qa-testing | jest, typecheck, native builds |
| Browser automation/QA | browser-senior | browseros-neo, qa-testing | snapshot/act/run, screenshots, console/network |
| Go | senior-backend, qa-engineer | code-quality-gate, qa-testing | go test ./..., go vet, race |
| Rust | senior-backend, qa-engineer | code-quality-gate, qa-testing | cargo test, clippy, fmt |
| Ruby/Rails | senior-backend, qa-engineer | code-quality-gate, qa-testing | rspec, rubocop, brakeman, migrations |
| Java/Kotlin | senior-backend, qa-engineer | code-quality-gate, qa-testing | gradle/maven test, static analysis |
| C#/.NET | senior-backend, qa-engineer | code-quality-gate, qa-testing | dotnet test, format, analyzers |
| PHP | senior-backend, qa-engineer | code-quality-gate, qa-testing | phpunit, phpstan, cs-fixer |
| Security-sensitive | security-auditor, code-reviewer | security-audit, code-scans | authz tests, secret scan, threat checks |
| Performance | performance-optimizer, qa-engineer | latency-optimizer, code-scans | baseline, profile, before/after |
| CI/deploy | senior-devops, ci-watcher | fix-ci, loop-on-ci, release-it | pipeline, smoke tests, rollout check |

Always add `swe-verifier` before finishing. Add `code-reviewer` for auth, payments, data, money, security or public APIs. Add `thermo-nuclear-code-quality-review` for large diffs, new abstractions or files approaching 1k lines.

`ui-senior`, `frontend-senior` and `backend-senior` are global subagents fixed to MiniMax M4. They use the repository skills above, so an orchestrator can delegate a specialist lane to a second model without changing the parent conversation's model.

For mobile apps, use the global MiniMax M4 subagents `mobile-architect`, `flutter-senior`, `ios-senior`, `android-senior`, `react-native-senior` and `mobile-qa-senior`. They cover platform choice, native and cross-platform implementation, and simulator/emulator QA.

For signed-in or visual web work, use the global `browser-senior` subagent. It prefers BrowserOS neo when its MCP tools are connected and otherwise uses the built-in browser tools for unauthenticated, non-destructive checks.

## 5. How much to use

- **Small, local, low risk**: main agent + focused test + `swe-verifier`. No extra agents.
- **One domain, medium risk**: one specialist subagent + `swe-qa-gate` + `swe-verifier`.
- **Cross-domain or high risk**: orchestrator plan, parallel worktrees, specialist reviewers, `swe-qa-gate`, `swe-verifier`, `code-reviewer`.
- **Do not use all skills/agents by default.** Use all only when the task genuinely crosses domains or the risk justifies it.
- **Do not parallelize writes in the same worktree.** Use child conversations with `isolation: worktree`.

## 6. Required output

Return a compact plan before implementation:

```json
{
  "stack": ["..."],
  "task_type": "backend|frontend|mobile|data|infra|security|performance|qa|docs|mixed",
  "risk": "low|medium|high",
  "parallel": false,
  "agents": ["..."],
  "skills": ["..."],
  "flow": ["step 1", "step 2"],
  "qa_gates": ["command or check"],
  "notes": ["constraints or unknowns"]
}
```
