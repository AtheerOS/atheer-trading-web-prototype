# Strategy Engine, Orchestrator & Quantitative CFD Specifications

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-003` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/strategyEngine.ts` + `server/strategyOrchestrator.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Implemented Strategy Templates & Central Orchestrator

Supported deterministic strategy templates:
1. `SMA_CROSSOVER` (Trend-following moving average crossover)
2. `RSI_MEAN_REVERSION` (Mean-reversion oscillator extremes)
3. `BOLLINGER_MEAN_REVERSION` (Statistical outer-band reversion)
4. `ATR_BREAKOUT` (Volatility expansion range breakout)
5. `VWAP_EMA_MOMENTUM` (Intraday trend + VWAP institutional flow alignment)

**Central Strategy Orchestrator (`server/strategyOrchestrator.ts`)**:
- Evaluates only `ARMED` strategies.
- Enforces **Regime Gating** (`allowedRegimes` must include current `MarketIntelligenceSnapshot.regime`), **Signal Confidence Threshold**, **Per-Strategy Cooldown**, and **Opposite-Signal Conflict Resolution** (never allow simultaneous conflicting entries on the same epic/account).

## 2. Diagram 11 — Strategy Execution Architecture

```mermaid
flowchart TB
    STRAT["Armed Strategies Registry\n(Templates 1..5)"] --> EVAL["Strategy Evaluator\n(Signal + Confidence + SL/TP)"]
    INTEL["MarketIntelligenceSnapshot\n(Regime + ATR + Z-Score)"] --> ORCH["Central Strategy Orchestrator"]
    EVAL --> ORCH

    ORCH --> CHECK_R{"Regime Allowed &\nNot ABNORMAL?"}
    CHECK_R -->|"No"| SUP_R["SUPPRESSED_REGIME\n(Audit Logged)"]
    CHECK_R -->|"Yes"| CHECK_C{"Conflict or Cooldown\non Epic?"}
    CHECK_C -->|"Yes"| SUP_C["SUPPRESSED_CONFLICT / COOLDOWN"]
    CHECK_C -->|"No"| RISK["CentralRiskEngine\n(Fail-Closed Validation)"]
    RISK -->|"Approve / Clamp"| OMS["ExecutionGateway & OMS"]
```

---

## 3. Concrete Quantitative CFD Strategy Specifications

### Strategy Spec A — Gold CFD (`GOLD`) Dual-Regime Trend Pullback
- **Instrument**: `GOLD` (Spot Gold CFD), Timeframe: `MINUTE_15`.
- **Eligible Regimes**: `TRENDING` only (`ADX(14) >= 24`, suppressed during `ABNORMAL` news spikes or `RANGING`).
- **Entry Logic (`VWAP_EMA_MOMENTUM`)**:
  - **Long**: `Close > EMA(50)` and `Close > VWAP` and `EMA(9)` crosses above `EMA(21)` with `RSI(14) in [45, 68]` and `BOS_BULLISH` confirmation.
  - **Short**: Mirror condition below `EMA(50)` and `VWAP` with `RSI(14) in [32, 55]`.
- **Stop Loss & Target**:
  - Initial Stop Distance: $\max(1.8 \times \text{ATR}_{14},\; \text{instrument.minStopDistance})$.
  - Initial Take Profit: $3.2 \times \text{ATR}_{14}$ (`1.78R` initial; managed dynamically by `TradeLifecycleEngine`: move to Breakeven at `+1.0R`, ATR trail at `+1.5R`).
- **Session / Spread Filter**: Reject if live spread exceeds `0.15%` or during daily rollover illiquidity window.

### Strategy Spec B — Crude Oil CFD (`OIL_CRUDE`) Volatility Breakout & Mean-Reversion Hybrid
- **Instrument**: `OIL_CRUDE` (WTI Crude Oil CFD), Timeframe: `MINUTE_15` / `HOUR`.
- **Breakout Leg (`ATR_BREAKOUT`)**:
  - Active when `regime in ['TRENDING', 'HIGH_VOLATILITY']` (not `ABNORMAL`).
  - Long breakout if `Close > DonchianHigh(20) + 0.25 * ATR(14)` with rising `OBV`; Stop at `2.0 * ATR(14)`.
- **Mean-Reversion Leg (`BOLLINGER_MEAN_REVERSION`)**:
  - Active strictly in `RANGING` (`ADX < 20`).
  - Long when `Close <= LowerBB(20, 2)` and `RSI(14) < 32`, Stop at `1.5 * ATR(14)`, Target at `MidBB(20)`.

---

## 4. Backtesting Realism & Anti-Overfitting Controls

- **Execution Friction Modeling**: Backtester (`POST /api/strategies/:id/backtest`) deducts configurable half-spread + slippage bps per side (`server/backtester.ts`) and uses realistic bar-close / next-bar fill assumptions without lookahead bias.
- **Anti-Overfitting Standards (`SPECIFIED` for Phase 6 Quant Validation)**:
  1. Strict In-Sample / Out-of-Sample (`70% / 30%`) split + anchored **Walk-Forward Optimization**.
  2. Minimum sample requirement (`>= 100` simulated trades before statistical significance).
  3. Parameter stability check across neighboring periods (reject brittle needle-peak Sharpe parameters).
