# Centralized Risk Engine Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-RSK-001` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/riskEngine.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Fail-Closed Risk Architecture

`CentralRiskEngine` sits as a non-bypassable synchronous gatekeeper ahead of `ExecutionGateway`. Any uncertainty—missing quote, unknown equity, unverified instrument rules, active kill switch, or `LIVE` environment flag violation—defaults strictly to `REJECT`.

## 2. Diagram 12 — Centralized Risk Engine Architecture

```mermaid
flowchart TB
    REQ["Order / Modify Request\n(Manual Ticket | Strategy | Lifecycle)"] --> ENV{"1. LIVE Lock &\nKill Switch Guard"}
    ENV -->|"Locked or Engaged"| REJ["REJECT\n(Audit + Block)"]
    ENV -->|"Pass"| DATA{"2. Fresh Quote &\nInstrument Rules Valid?"}
    DATA -->|"Missing / Stale / Market Closed"| REJ
    DATA -->|"Valid"| ACCT{"3. Daily Loss &\nDrawdown Within Limit?"}
    ACCT -->|"Breached"| TRIP["Auto-Trip Kill Switch +\nREJECT"]
    ACCT -->|"Pass"| SIZE["4. Position Sizing,\nStop Distance & Exposure Check"]
    SIZE -->|"Size == 0 or Exceeds Max"| REJ
    SIZE -->|"Needs Clamp"| CLAMP["CLAMP Size to Max Allowed\n(or REJECT if < minDealSize)"]
    SIZE -->|"Within Policy"| APP["APPROVE\n(RiskDecision + Idempotency)"]
    CLAMP --> APP
    APP --> EG["ExecutionGateway"]
```

## 3. Mandatory Sequential Validation Pipeline (11 Gates)

1. Server Environment Guard (`demo` allowed; `live` blocked unless `CAP_ALLOW_LIVE_TRADING === 'true'`).
2. Kill Switch status (`killSwitch.active === false`).
3. Instrument status (`marketStatus === 'TRADEABLE'`, or `EDITS_ONLY` for closes/stop edits).
4. Fresh Quote check (valid positive `bid` and `ask`).
5. Spread Guard (`spreadPct <= policy.maxSpreadPct`).
6. Mandatory Stop-Loss presence & minimum distance (`stopDistance >= max(policy.minStopDistance, market.minStopDistance)`).
7. Daily Loss & Peak Drawdown Limit check.
8. Concurrent Open Positions & Working Order cap (`openCount < policy.maxConcurrentPositions`).
9. Per-Trade Equity Risk & Automatic Size Clamping (`risk <= equity * maxRiskPerTradePct`).
10. Symbol Exposure & Total Portfolio Exposure cap (`symbolExposure <= maxSymbolExposurePct`, `portfolioExposure <= maxPortfolioExposurePct`).
11. Cooldown & Minimum Deal Size (`size >= market.minDealSize`, aligned to `sizeIncrement`).
