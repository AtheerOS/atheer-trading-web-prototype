# Master Test Plan

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-QA-002` |
| **Version** | `1.0.0` |
| **Status** | `APPROVED` (Phase 3–4 Suite) |
| **Date** | `2026-11-30` |

---

## 1. Automated Verification Commands

| Check | Command | Passing Criterion |
| :--- | :--- | :--- |
| Core Trading & Risk Suite | `npm test` (`tsx --test tests/tradingCore.test.ts`) | All 13+ assertions pass, exit 0 |
| Firestore Rules Suite | `npx tsx --test firestore.rules.test.ts` | Auth isolation & immutable audit verified |
| Rules Linter | `npx eslint firestore.rules` | 0 warnings, 0 errors |
| TypeScript & Bundle Build | `npm run lint && npm run build` | `tsc --noEmit` 0 errors + clean Vite bundle |

## 2. Gate F Live DEMO Verification Protocol (When Credentials Provided)

1. Confirm `CAP_ALLOW_LIVE_TRADING` is unset/false (`DEMO` only).
2. Authenticate via Broker Connection UI (`POST /api/broker/connect`, `environment: 'demo'`).
3. Verify account list, active equity, and market details (`minDealSize`, `marketStatus === 'TRADEABLE'`, e.g., 24/7 crypto CFD `BTCUSD` or open CFD market).
4. Execute **minimum allowable deal size** market order with valid stop-loss & take-profit.
5. Record broker `dealReference`, `/confirms` `dealId`, fill price, position modification (`PUT /api/positions/:dealId`), controlled closure (`DELETE /api/positions/:dealId`), and final `POST /api/reconcile` confirmation.
