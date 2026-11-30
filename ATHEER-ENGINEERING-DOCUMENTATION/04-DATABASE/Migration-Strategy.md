# Database Migration & Partitioning Strategy

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DB-005` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Pre-Phase 5) |
| **Date** | `2026-11-30` |

---

## 1. Migration Tooling & Workflow

- **Tooling**: Drizzle ORM (`drizzle-kit`) or versioned raw SQL migrations (`migrations/0001_init_atheer_core.sql`, `0002_partitions.sql`, `0003_seed_roles_environments.sql`).
- **Rules**:
  1. Forward-only migrations for production (`DROP COLUMN` prohibited while previous app revision is active).
  2. Every schema PR must run against an ephemeral PostgreSQL 16 test container in CI before Gate G promotion.
  3. Automatic monthly partition pre-creation cron (`market_data_ticks_YYYY_MM`, `historical_candles_YYYY`, `audit_logs_YYYY_MM`).

## 2. Hybrid-to-PostgreSQL Cutover Plan (Phase 5)

1. Provision Cloud SQL PostgreSQL 16 instance inside private VPC.
2. Apply `0001_init_atheer_core.sql` and verify trigger immutability tests.
3. Implement dual-write repository layer behind `SessionManager` (PostgreSQL primary + optional Firestore UI sync).
4. Backfill existing Firestore `strategies`, `risk_policy`, `lifecycle_config`, and `audit` events into PostgreSQL with source-hash verification.
5. Switch `GET /api/workspace/snapshot` and `/api/reconcile` startup hydration to read from PostgreSQL.
