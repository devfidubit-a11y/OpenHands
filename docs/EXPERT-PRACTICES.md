# Expert practices and skills

All OpenHands agent profiles and file-based subagents use
`deepseek-v4.1-flash-1214`. The only ACP exception is `claude-code`, which uses
its own runtime. This page is the index for the engineering-practice skills and
the expert profiles that load them.

## Inventory

| Area | Skill | Profile / lane | Status |
| --- | --- | --- | --- |
| Ponytail / smallest complete change | `skills/ponytail/SKILL.md` | skill only; load with `/ponytail` | present |
| DevOps / SRE | `skills/senior-devops/SKILL.md` | `devops-senior` | present |
| Docker and container operations | `skills/docker-containers/SKILL.md` | `devops-senior`, `senior-devops` | present |
| Backend architecture | `skills/senior-backend/SKILL.md` | `backend-senior` subagent; `minimax-m4-backend-senior` profile | present |
| System architecture / ADRs | `skills/senior-architect/SKILL.md` | `backend-architect` design lane via specialist subagents | present |
| Database design patterns | `skills/db-architect/SKILL.md` | `db-architect` | **added** |
| Senior DB architect | `skills/db-architect/SKILL.md` | `db-architect` | **added** |
| Rust senior | `skills/rust-senior/SKILL.md` | `rust-senior` | **added** |
| Senior frontend | `skills/senior-frontend/SKILL.md` | `frontend-senior` subagent; `minimax-m4-frontend-senior` profile | present |
| UI/design quality | `skills/openhands-ui-design`, `impeccable`, `refactoring-ui`, `web-typography` | design/frontend lanes | present |
| QA and verification | `skills/qa-testing`, `swe-verifier`, `swe-qa-gate` | all implementation lanes | present |

Rust stack versions are already tracked by `docs/STACK_DOCS.md` and
`scripts/stack-docs-lib.mjs` / `scripts/stack-release-history.mjs`. The new
`rust-senior` skill adds the engineering playbook; it does not duplicate the
release watcher.

## What each practice covers

### DevOps / SRE

`senior-devops` covers reproducible pinned builds, least privilege, explicit
health checks, structured observability, safe rollout and rollback, tested
backups (RPO/RTO), incident response and infrastructure change control. The
`devops-senior` profile loads it together with `docker-containers`,
`security-audit` and `change-safety-guard`.

### Backend architecture

`senior-backend` covers API design, boundary validation, data and migrations,
authn/authz, idempotency, transactions, background jobs, timeouts/retries,
logging and tests. `senior-architect` covers constraints, service boundaries,
data modeling, integration contracts, scaling, migrations and ADRs. Use
`backend-senior` for implementation and `swe-verifier`/`code-reviewer` for
independent verification.

### Database design and senior DB architecture

`db-architect` is the deep playbook: invariants and tenancy, normalization and
deliberate denormalization, keys and constraints, index selection,
`EXPLAIN (ANALYZE, BUFFERS)`, isolation anomalies, locking, idempotency,
expand/migrate/contract, zero-downtime migrations, replication, partitioning,
sharding, OLTP vs OLAP, backups and least privilege. The `db-architect` profile
requires a schema/ERD, index plan, migration and rollback plan, query evidence
and capacity estimate.

### Rust senior

`rust-senior` covers Cargo/workspace/MSRV and lints, ownership and lifetimes,
newtypes/enums for invariants, trait and error design, async/Tokio,
cancellation safety, bounded concurrency, unsafe/FFI invariants, profiling,
criterion, property/fuzz/loom tests, clippy/fmt/deny/audit and release
cross-compilation. The `rust-senior` profile follows the exact toolchain in the
repository.

### Senior frontend

`senior-frontend` covers framework fit, server/client boundaries, data and
state ownership, strict types, forms, Core Web Vitals, bundle/images/fonts,
accessibility, security, component/E2E tests and the production build. Pair it
with `openhands-ui-design`, `impeccable`, `refactoring-ui` and
`web-typography` for product design quality, and verify in the running product.

### Ponytail

`ponytail` is the lazy-senior mode: the smallest complete change, use existing
helpers and dependencies, no speculative abstractions, one small test for new
non-trivial logic, and a one-line note on what was skipped or risked. It is a
skill, not a separate agent; load it with `/ponytail` or the trigger words in
its description. It must not cut validation, error handling, security,
accessibility or anything the user asked for.

## How to use

Select `db-architect`, `rust-senior` or `devops-senior` in **Agents**, or ask a
concierge/engineering-director conversation to deploy that specialist for a
task. All three use 1214, all skills and all MCP servers. For backend and
frontend execution, use the existing `backend-senior` / `frontend-senior`
subagents (or the `minimax-m4-*` profiles, which now also run on 1214).

## Verification

Run a conversation with the target profile and ask it to load its skill. The
skill list must contain the matching name; the LLM must be
`openrouter/deepseek/deepseek-v4.1-flash-1214`. Report the exact commands,
tests, query plans or screenshots produced; do not accept a narrative claim.
