# Default Risk Policies & Hard Ceiling Constraints

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-RSK-003` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/riskEngine.ts` + `PUT /api/risk/policy`) |
| **Date** | `2026-11-30` |

---

## 1. Baseline Policy Values (DEMO & Initial Baseline)

| Parameter | Default Value | Hard Server Ceiling | Description |
| :--- | :--- | :--- | :--- |
| `maxRiskPerTradePct` | `1.0%` | `5.0%` | Maximum equity loss at stop distance per trade |
| `maxDailyLossPct` | `3.0%` | `10.0%` | Daily realized + unrealized loss limit before kill switch |
| `maxConcurrentPositions` | `5` | `20` | Open positions ceiling across active account |
| `maxSymbolExposurePct` | `25.0%` | `100.0%` | Maximum single-epic notional exposure vs equity |
| `maxPortfolioExposurePct` | `100.0%` | `300.0%` | Aggregate notional exposure vs equity |
| `maxSpreadPct` | `0.60%` | `2.0%` | Maximum bid-ask spread allowed at entry |
| `minStopDistance` | Instrument min | `>= market.minStopDistance` | Enforces mandatory stop protection |
| `cooldownSeconds` | `60s` | `>= 0s` | Minimum inter-trade interval per epic/strategy |

## 2. Policy Mutation Rules

- `PUT /api/risk/policy` validates bounds strictly server-side; negative limits, zero stop protections, or ceilings exceeding hard maximums are rejected (`400 VALIDATION_ERROR`).
- Changes immediately persist to active session state, emit an `audit` event, and sync to Firestore (`users/{uid}/workspace/risk_policy`).
