---
name: swe-flow-chatwoot
description: >
  Repository-specific SWE flow for the Chatwoot fork (Rails + Vue) and the Dracma
  support agent. Use when the workspace has Gemfile, app/, enterprise/, spec/,
  dracma-support-agent or pnpm-lock.yaml, or the path contains chatwoot.
triggers:
- /chatwoot-flow
---

# Chatwoot / Dracma flow

## Detect
Use this flow when the repo has `Gemfile`, `.ruby-version`, `app/`, `spec/`, `enterprise/`, `dracma-support-agent/` and `pnpm-lock.yaml`.

Ruby is 3.4.4 through rbenv. Run `eval "$(rbenv init -)"` before Ruby commands and use `bundle exec`.

## Setup
```bash
eval "$(rbenv init -)"
bundle install
pnpm install
```

## Backend flow
1. Trace the controller, policy, service, model and job path. Check `enterprise/` overlays before changing core behaviour.
2. Reuse existing services, presenters, policies and errors.
3. Add a model/service/request spec for the behaviour, including permissions and failures.
4. Run focused specs, then the affected suite, lint and security checks.
5. If a migration or query changes, inspect generated SQL and migration safety.
6. `swe-qa-gate` and `swe-verifier`.

Commands:
```bash
bundle exec rspec spec/path/to/file_spec.rb
bundle exec rspec spec/path/to/file_spec.rb:LINE
bundle exec rubocop app/path/file.rb spec/path/file_spec.rb
bundle exec brakeman -q
RAILS_ENV=test bundle exec rails db:test:prepare
```

## Frontend flow (Vue)
1. Find the existing component, design token and composable.
2. Use `<script setup>`, existing design-system utilities and Tailwind; no scoped CSS.
3. Cover loading, empty, error, responsive, keyboard and screen-reader states.
4. Run focused Vitest, ESLint and the affected view/spec.
5. `swe-qa-gate` and `swe-verifier`; `code-reviewer` for shared state or public contracts.

Commands:
```bash
pnpm test path/to/file.spec.js
pnpm exec eslint app/path/to/file.vue
pnpm eslint
```

## Dracma support agent flow
The support agent lives in `dracma-support-agent/` (Node ESM, no framework). It owns webhook handling, triage, memory/FAQ, site chat, CRM tickets and maintenance.

1. Read `dracma-support-agent/README.md` and the changed module.
2. Keep public answers grounded in approved memory; never invent prices, approvals or delivery promises.
3. Add or update `node:test` tests; update FAQ/Qdrant counts when adding FAQ documents.
4. Run the full support-agent suite and syntax checks.
5. `swe-qa-gate` + `swe-verifier`.

Commands:
```bash
cd dracma-support-agent
node --test test/*.test.js
node --check src/server.js
```

## Deployment
Only when the user explicitly asks. Dracma production is the Railway project `bubbly-success`, environment `production`, services `web`, `worker` and `dracma-agentbot`.

```bash
railway redeploy --from-source -s web -e production -y
railway redeploy --from-source -s worker -e production -y
railway redeploy --from-source -s dracma-agentbot -e production -y
curl -fsS https://soporte.dracma.club/api
curl -fsS https://dracma-agentbot-production.up.railway.app/healthz
curl -fsS 'https://dracma-agentbot-production.up.railway.app/readyz?external=1'
```

Never deploy a stale branch. Production tracks `develop`; `dracma-agentbot` builds `dracma-support-agent/Dockerfile`. Use a feature branch and PR for code changes.

## Guardrails
- One worktree/branch per task; never commit to the default branch.
- Check OSS and Enterprise paths for core/API changes.
- Do not weaken tests, permissions or tenant isolation to pass a gate.
- Do not print secrets, tokens or customer data.
