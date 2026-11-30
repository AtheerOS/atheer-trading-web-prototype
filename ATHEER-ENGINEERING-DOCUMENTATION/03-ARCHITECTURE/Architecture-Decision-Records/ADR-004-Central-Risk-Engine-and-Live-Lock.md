# ADR-004: Centralized Fail-Closed Risk Engine and Server-Enforced LIVE Execution Lock

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-004` |
| **Status** | `APPROVED` (`IMPLEMENTED` in `server/riskEngine.ts` & `server/executionGateway.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Context

Multiple strategies, manual workstation tickets, and automated trade-lifecycle adjustments must never independently issue unvetted broker orders or allow accidental live-capital execution during development, DEMO testing, or misconfigured deployments.

## 2. Decision

1. **Single Central Execution Path**: Every market order, working order, stop/limit modification, and position close MUST pass through `CentralRiskEngine.evaluateOrder()` -> `ExecutionGateway.submit*()`.
2. **Fail-Closed Default**: Missing market quotes, unverified instrument rules, expired broker sessions, active kill switch, breached exposure/drawdown/spread limits, or unknown account equity force automatic `REJECT`.
3. **Hard Server LIVE Lock**: Regardless of UI selector state, `LIVE` execution is unconditionally rejected with HTTP `403 LIVE_TRADING_LOCKED` unless server environment variable `CAP_ALLOW_LIVE_TRADING === 'true'` (and Gate H authorization is signed).

## 3. Consequences

- **Positive**: Capital preservation invariant holds regardless of buggy strategies or tampered client requests; verified by `tests/tradingCore.test.ts` (including Test #13 LIVE/manual boundary check).
- **Negative**: Slight latency overhead (< 2 ms in-process) and strict dependency on fresh quote snapshots before order submission.
