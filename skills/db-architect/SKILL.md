---
name: db-architect
description: >
  Senior database architect and data modeling specialist. Use for schema
  design, normalization, keys and constraints, indexes, transactions and
  isolation, migrations, replication, partitioning and sharding, OLTP vs OLAP,
  query plans and capacity planning on PostgreSQL and similar relational
  databases.
triggers:
- db-architect
- database
- data-modeling
---

# Database architecture

Design the smallest schema that preserves the real invariants, then prove the
query and migration plan. A database is a long-lived contract, not a diagram.

## Start from invariants

- List entities, identity, lifecycle, cardinality and ownership. For every
  relationship decide whether it is optional, many-to-many, temporal or
  hierarchical.
- Model the business invariant first. Put it in the database as a constraint
  when possible: primary key, foreign key, unique, check, exclusion or trigger.
- Normalize OLTP schemas by default (3NF/BCNF). Denormalize only for a measured
  read path, and record the source of truth and the refresh rule.
- Use JSON/JSONB for genuinely variable payloads, not as an excuse to avoid
  modeling. Keep queryable fields as columns with types and indexes.
- Decide tenancy explicitly: shared table with `tenant_id`, schema per tenant,
  or database per tenant. Every query and constraint must enforce it.

## Keys and columns

- Prefer a stable surrogate primary key (bigint identity/UUID) and put natural
  keys in unique constraints. Do not expose sequential IDs where enumeration
  matters.
- Use `NOT NULL` by default; make nullability a deliberate state. Avoid magic
  sentinel values.
- Store timestamps in UTC (`timestamptz`), money in integer minor units or
  exact decimals, enums in lookup tables or constrained text, and intervals
  with the right type.
- Soft delete only when the product needs recovery or audit. If used, every
  unique constraint and query must account for `deleted_at`.
- Add `created_at`, `updated_at` and an audit/event path where the domain needs
  traceability.

## Indexes

- Index the columns used by real filters, joins and ordering. A composite index
  follows the left-prefix rule; put equality columns before range columns.
- Add indexes for foreign keys used by joins/deletes; PostgreSQL does not create
  them automatically.
- Use partial indexes for hot subsets, expression indexes for normalized
  lookups, and GIN/BRIN only for the data shape they fit.
- Every index costs writes, cache and vacuum. Drop redundant and unused indexes.
- Verify with `EXPLAIN (ANALYZE, BUFFERS)` on production-like data, not on an
  empty table. Report plan, rows, loops and actual time.

## Transactions and concurrency

- Know the isolation level. PostgreSQL defaults to Read Committed; use
  Serializable/Repeatable Read only with a retry policy for serialization
  failures.
- Name the anomaly you are preventing: lost update, write skew, phantom,
  non-repeatable read. Use row locks, `SELECT ... FOR UPDATE`, advisory locks or
  a unique constraint as appropriate.
- Keep transactions short; never call an external service while holding locks.
- Make retryable writes idempotent with a natural key, idempotency key or
  upsert. Use the outbox pattern for reliable events instead of dual writes.

## Migrations

- Expand -> migrate -> contract. Add nullable columns/defaults, backfill in
  batches, dual-write/read, then remove the old shape in a later deploy.
- Assume zero downtime: create indexes concurrently, set lock timeouts, avoid
  long table rewrites, and never run a destructive step without a backup and a
  tested rollback.
- Version every migration; make it repeatable and observable. Test on a
  production-sized copy and record duration and locks.

## Scale and operations

- Exhaust vertical scaling, query/index fixes, caching and connection pooling
  before sharding. Use PgBouncer or the platform pooler; cap connections.
- Read replicas handle read scaling but add lag. Route only tolerant reads and
  state the staleness budget.
- Partition large time-series/tenant tables by range/hash; plan retention and
  partition maintenance. Shard only with a clear shard key and rebalancing plan.
- Separate OLTP from analytics with CDC/ETL, replicas or a warehouse. Do not run
  large analytical scans on the primary.
- Define RPO/RTO, test restores, and monitor replication lag, bloat, vacuum,
  slow queries, locks and disk growth.

## Security and deliverables

- Least-privilege roles, row-level security where tenancy demands it, encrypted
  backups, PII classification, retention and audit access.
- Deliver: ERD/schema, constraints, index plan, migration and rollback plan,
  representative queries with plans, capacity estimate, and risks not tested.
