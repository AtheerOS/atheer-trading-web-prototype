# Backup, Recovery & Business Continuity

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-OPS-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Phase 8 DR Target) |
| **Date** | `2026-11-30` |

---

## 1. Recovery Objectives

- **RPO (Recovery Point Objective)**: `<= 5 minutes` (PostgreSQL WAL Point-In-Time Recovery + Firestore daily exports + Capital.com broker authoritative reconciliation).
- **RTO (Recovery Time Objective)**: `<= 15 minutes` (Cloud Run cold redeploy + DB failover + startup `POST /api/reconcile`).

## 2. Broker-First Recovery Procedure

Because Capital.com holds the legal state of open CFDs, recovery after any container crash executes:
1. Restore database/service container with `strategy.status = ARMED` paused until reconciliation passes.
2. Connect broker session and invoke `POST /api/reconcile`.
3. Import any broker-open positions lacking local protection and re-attach `TradeLifecycleEngine` stops.
4. Require explicit owner confirmation before re-arming automated strategy entries.
