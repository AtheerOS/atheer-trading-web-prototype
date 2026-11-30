# Data Dictionary & Precision Standards

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DB-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (PG) / `IMPLEMENTED` (Runtime Types in `src/types.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Domain Type Standards

| Logical Type | PostgreSQL Type | TypeScript Runtime Type | Precision / Rule |
| :--- | :--- | :--- | :--- |
| Monetary / Balance / PnL | `NUMERIC(20, 8)` | `number` / decimal string | 8 decimal places, rounded via `round2` or tick-size helper prior to broker submission |
| Order Quantity / Size | `NUMERIC(20, 8)` | `number` | Must conform to `min_deal_size`, `max_deal_size`, and `size_increment` |
| Price / Bid / Ask / Stop | `NUMERIC(20, 8)` | `number` | Exact instrument decimal digits (`decimalPlacesFactor`) |
| Timestamp | `TIMESTAMPTZ` | `string` (ISO-8601 UTC) / `number` (epoch ms) | Always UTC; local timezone formatting only in React presentation layer |
| Primary Identifier | `UUID` | `string` | UUIDv4 generated server-side |
| Idempotency Key | `TEXT` | `string` | Caller or orchestrator deterministic key, unique index enforced |

## 2. Canonical Table Inventory (26 Tables)

| # | Table Name | Category | Retention Policy |
| :--- | :--- | :--- | :--- |
| 1–3 | `roles`, `permissions`, `users` | Identity & RBAC | Permanent (soft-delete via `is_active`) |
| 4–7 | `account_environments`, `api_credential_refs`, `broker_connections`, `broker_accounts` | Broker Session & Environment | Permanent metadata; expired sessions pruned > 90d |
| 8–11 | `instruments`, `market_data_ticks`, `historical_candles`, `indicators` | Market Data & Quant | Ticks: 30d hot + archive; Candles: 5+ years partitioned |
| 12–15 | `strategies`, `strategy_configurations`, `trading_signals`, `ai_decisions` | Strategy & Advisory AI | Permanent versioned configs; signals/AI >= 3 years |
| 16–20 | `risk_evaluations`, `orders`, `executions`, `positions`, `position_events` | Risk, OMS & Lifecycle | Permanent (regulatory/audit minimum 7 years) |
| 21–22 | `transactions`, `account_snapshots` | Financial Ledger | Permanent (7+ years) |
| 23–26 | `notifications`, `audit_logs`, `system_settings`, `reconciliation_records` | Ops & Governance | `audit_logs` permanent immutable partitioned partitions |

## 3. Current Implemented Firestore Workspace Mapping (`src/services/firestoreWorkspace.ts`)

| Firestore Path | Maps To Target PG Table(s) | Current Verification |
| :--- | :--- | :--- |
| `users/{uid}` | `users` | `VERIFIED` via `firestore.rules` |
| `users/{uid}/workspace/risk_policy` | `system_settings` / policy record | `VERIFIED` (`hydrateWorkspaceState`) |
| `users/{uid}/workspace/lifecycle_config` | `system_settings` / lifecycle policy | `VERIFIED` |
| `users/{uid}/strategies/{strategyId}` | `strategies` + `strategy_configurations` | `VERIFIED` |
| `users/{uid}/audit/{eventId}` | `audit_logs` | `VERIFIED` (`allow update, delete: if false`) |
