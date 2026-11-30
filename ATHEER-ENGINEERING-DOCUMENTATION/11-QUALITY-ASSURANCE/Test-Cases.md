# Executable Test Cases Catalog

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-QA-003` |
| **Version** | `1.0.0` |
| **Status** | `VERIFIED` (TC-01..TC-14 Mock/Rules) / `SPECIFIED` (TC-15..TC-20 Live DEMO & PG) |
| **Date** | `2026-11-30` |

---

| Case ID | Test Description | Source File / Gate | Status |
| :--- | :--- | :--- | :--- |
| `TC-01` | Risk Engine rejects order when quote missing or market closed (`FAIL_CLOSED`) | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-02` | Risk Engine clamps oversized order to `maxRiskPerTradePct` and enforces `minStopDistance` | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-03` | Kill Switch blocks all new orders and automatically disarms strategies | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-04` | ExecutionGateway enforces idempotency key deduplication (no double execution) | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-05` | ExecutionGateway polls `/confirms/:dealReference` and resolves `dealId` | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-06` | `ExecutionGateway` blocks `LIVE` order submission with `LIVE_TRADING_LOCKED` | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-07` | Modular indicator library computes SMA, EMA, KAMA, VWAP, RSI, MACD, ATR, BB, ADX, Z-score | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-08` | Market Intelligence classifies `TRENDING` vs `ABNORMAL` shock regimes accurately | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-09` | Strategy Orchestrator suppresses signals outside `allowedRegimes` or conflicting direction | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-10` | Deterministic Backtester deducts spread + slippage and reports realistic metrics | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-11` | Trade Lifecycle tightens trailing SL monotonically (`PUT /positions/:dealId`) on favorable move | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-12` | Trade Lifecycle closes automated position on `ABNORMAL` Z-score/spread shock; preserves manual lock | `tests/tradingCore.test.ts` | `VERIFIED` |
| `TC-13` | `firestore.rules` blocks unauthenticated reads, cross-user writes, and audit log updates/deletes | `firestore.rules.test.ts` | `VERIFIED` |
| `TC-14` | End-to-End Live Capital.com DEMO minimum-size round-trip trade + confirm + close + reconcile | Gate F Protocol | `BLOCKED` (Awaiting DEMO API key) |
| `TC-15` | PostgreSQL `prevent_mutation()` trigger rejects `UPDATE`/`DELETE` on `audit_logs` & `executions` | Phase 5 (Gate G) | `SPECIFIED` |
