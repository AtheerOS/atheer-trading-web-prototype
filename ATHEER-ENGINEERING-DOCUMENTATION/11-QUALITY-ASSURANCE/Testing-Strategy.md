# Comprehensive Testing Strategy (20 Verification Disciplines)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-QA-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (All 20 Disciplines) / Unit, Integration Mock & Firestore Rules `VERIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Testing Pyramid & 20-Discipline Coverage Matrix

| # | Discipline | Scope & Tooling | Current Status |
| :--- | :--- | :--- | :--- |
| 1 | Unit Testing | Pure indicator math, risk clamping, regime classification (`node --test`) | `VERIFIED` (`tests/tradingCore.test.ts` 13/13) |
| 2 | Component Testing | React workstation state hydration, order ticket guards | `SPECIFIED` (`tsc` & `vite build` `VERIFIED`) |
| 3 | Integration Testing | Express -> RiskEngine -> ExecutionGateway -> Mock Broker REST | `VERIFIED` (`tests/tradingCore.test.ts`) |
| 4 | End-to-End (E2E) | Browser login -> DEMO connect -> order -> close -> reconcile | `BLOCKED` (Gate F awaiting live DEMO credentials) |
| 5 | Contract Testing | Capital.com DTO normalization & OpenAPI schema alignment | `SPECIFIED` |
| 6 | API Fuzzing / Validation | Boundary & malformed JSON payloads on `/api/*` | `SPECIFIED` |
| 7 | WebSocket Stream Testing | Connect, keepalive ping, 40-epic quota eviction, reconnect | `SPECIFIED` |
| 8 | Security & Auth Testing | Firestore Rules unit test + LIVE lock + token auth checks | `VERIFIED` (`firestore.rules.test.ts` 1/1 + LIVE test #13) |
| 9 | Penetration Testing | OWASP ZAP / external audit prior to Gate G | `DEFERRED` (Phase 8) |
| 10 | Static Analysis & Linting | TypeScript `--noEmit`, `eslint firestore.rules`, `vite build` | `VERIFIED` (0 errors) |
| 11 | Database Integrity Testing | PostgreSQL `NUMERIC(20,8)` & immutability trigger verification | `SPECIFIED` (Phase 5) |
| 12 | Performance & Latency | Tick-to-risk p99 < 50 ms under simulated bursts | `DEFERRED` (Phase 8) |
| 13 | Soak / Endurance Testing | 72h continuous DEMO session refresh + WS stability | `DEFERRED` (Phase 7) |
| 14 | Chaos & Fault Injection | Broker 5xx, timeout during `/positions`, network drop recovery | `SPECIFIED` (Idempotency mock `VERIFIED`) |
| 15 | Fail-Closed Risk Testing | Missing quote, zero equity, `LIVE` lock, kill switch checks | `VERIFIED` (`tests/tradingCore.test.ts`) |
| 16 | Quantitative / Backtest Realism | Spread + slippage deduction, no-lookahead check (`server/backtester.ts`) | `VERIFIED` (Test #12) |
| 17 | AI Boundary Testing | `advisoryOnly: true` enforcement and Gemini outage fallback | `SPECIFIED` |
| 18 | Reconciliation Testing | Orphaned position import & external close sync | `VERIFIED` (Mock confirm + reconcile) |
| 19 | Backup & DR Drill | PostgreSQL PITR restore & startup reconciliation drill | `DEFERRED` (Phase 8) |
| 20 | Acceptance / Gate Sign-off | Gate F (DEMO), Gate G (Prod), Gate H (LIVE authorization) | `BLOCKED` / `DEFERRED` |
