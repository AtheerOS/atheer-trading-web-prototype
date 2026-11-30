# Broker Reconciliation Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-BRK-005` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/executionGateway.ts` + `POST /api/reconcile`) |
| **Date** | `2026-11-30` |

---

## 1. Authoritative Truth Rule

The broker (`Capital.com REST API`) is always the legal and financial source of truth for open positions, working orders, margin balances, and realized fills. Local memory/database state must converge to broker state on startup, after every execution, and on periodic or manual `POST /api/reconcile`.

## 2. Reconciliation Algorithm

1. Fetch `GET /api/v1/accounts`, `GET /api/v1/positions`, and `GET /api/v1/workingorders`.
2. Diff broker `dealId` set against local open position/order cache:
   - **Broker-Only (Orphaned/External Fill)**: Import position into local state, attach default `TradeLifecycleEngine` protection config, emit `WARN` audit event.
   - **Local-Only (Closed Externally / SL-TP Hit)**: Mark local position `CLOSED`, capture closing activity from `/api/v1/history/activity`, preserve lifecycle audit history.
   - **Stop/Limit/Size Drift**: Overwrite local levels with broker-confirmed levels and log discrepancy.
3. On persistent unresolvable mismatch or failed broker sync, pause automated strategy entries (`RECONCILE_REQUIRED` state) until operator clearance.
