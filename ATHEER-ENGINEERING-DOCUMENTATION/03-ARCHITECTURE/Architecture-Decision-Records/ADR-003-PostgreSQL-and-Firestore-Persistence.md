# ADR-003: Dual-Stage Persistence — Hybrid Firestore (Current) to PostgreSQL 16 (Target Authoritative Store)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-003` |
| **Status** | `PROPOSED` (Firestore sync `IMPLEMENTED` & `VERIFIED`; PostgreSQL 16 `SPECIFIED`) |
| **Date** | `2026-11-30` |

---

## 1. Context

Current Phase 3–4 deployment uses Firebase Authentication + Cloud Firestore (`users/{uid}/workspace/*` with verified `firestore.rules`) for low-friction user workspace persistence (risk policies, strategy definitions, lifecycle overrides, audit snapshots). However, institutional algorithmic trading requires ACID transactions, immutable append-only ledger enforcement, `NUMERIC(20,8)` financial precision, foreign-key integrity across orders/executions/positions, and high-throughput OHLCV/tick time-series storage.

## 2. Decision

1. **Current Demo Hybrid Baseline (`IMPLEMENTED`)**: Maintain Firebase Auth + Firestore workspace sync for user strategies, risk policy, lifecycle config, and workspace audit trail (`src/services/firestoreWorkspace.ts`), while keeping authoritative live trading state in server memory per broker session (`server/sessionManager.ts`) hydrated via `/api/workspace/hydrate`.
2. **Target Authoritative Store (`SPECIFIED` for Phase 5 / Gate G)**: Provision PostgreSQL 16 (Cloud SQL Enterprise/Developer with Timescale-compatible partitioning for candles/ticks) as the single ACID source of truth for all 26 relational tables defined in `04-DATABASE/Database-Design.md`.

## 3. Consequences

- **Positive**: Preserves working verified persistence today without blocking Gate F DEMO testing, while guaranteeing an unambiguous SQL migration path for Gate G production readiness.
- **Negative**: Until PostgreSQL is provisioned, server restart clears ephemeral non-persisted tick buffers and requires re-authentication to Capital.com + workspace hydration.
