# Autonomous Trade Lifecycle & Position Management Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-006` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/tradeLifecycle.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Managed Position Lifecycle Rules

`TradeLifecycleEngine` continuously evaluates open positions against real-time prices, unrealized R-multiples, holding duration, and `MarketIntelligenceSnapshot.regime`:
- **Breakeven Protection**: Once unrealized favorable move reaches configured threshold (`breakevenTriggerPct` / R-multiple), automatically tightens `stopLevel` to `entryPrice +/- buffer` via Risk Engine + Execution Gateway (`PUT /api/v1/positions/:dealId`).
- **Dynamic Trailing Stop**: Tightens `stopLevel` monotonically (never widens risk) as favorable excursion grows (`trailingStepPct`).
- **Time-Based Exit**: Closes stagnant positions exceeding `maxHoldingMinutes` if momentum stalls.
- **Regime Invalidation Exit (`ABNORMAL`)**: Closes automated strategy-managed positions immediately (`CLOSE_INVALIDATED`) when `regime === 'ABNORMAL'` (extreme Z-score shock or spread blow-out). Manual positions respect `manualOverride` protections unless the owner Kill Switch triggers.

## 2. Diagram 16 — Position Lifecycle State Diagram

```mermaid
stateDiagram-v2
    [*] --> OPEN : Broker Confirm ACCEPTED (dealId Created)
    OPEN --> BREAKEVEN_PROTECTED : Favorable Move >= Breakeven Trigger\n(PUT /positions/:dealId Stop -> Entry)
    BREAKEVEN_PROTECTED --> TRAILING : Price Advances Past Trail Step\n(Monotonic Stop Tightening)
    TRAILING --> TRAILING : New High/Low Watermark Tightens SL

    OPEN --> CLOSING : ABNORMAL Regime / Max Hold / Manual Close
    BREAKEVEN_PROTECTED --> CLOSING : SL/TP Hit or Regime Invalidation
    TRAILING --> CLOSING : Trailing SL Hit / Regime Invalidation / Manual Close

    OPEN --> ORPHANED : Reconcile Detects Missing Local Metadata
    ORPHANED --> OPEN : Attached Default Lifecycle Guard
    CLOSING --> CLOSED : DELETE /positions/:dealId Confirmed
    CLOSED --> [*]
```
