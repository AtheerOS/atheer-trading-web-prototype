# Risk Engine Mathematical Formulas

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-RSK-002` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/riskEngine.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Position Sizing & Risk Equations

Let account equity be $E$, entry price $P_e$, stop price $P_s$, stop distance $D_s = |P_e - P_s|$, contract value multiplier $M$, and max per-trade risk fraction $r_{\max} = \frac{\text{maxRiskPerTradePct}}{100}$.

1. **Maximum Dollar Risk per Trade**:
   $$R_{\max} = E \times r_{\max}$$
2. **Risk-Constrained Maximum Size**:
   $$Q_{\text{risk}} = \frac{R_{\max}}{D_s \times M}$$
3. **Symbol Exposure Constrained Size**:
   Given existing symbol notional $N_{\text{sym}}$ and max symbol exposure fraction $e_{\text{sym}} = \frac{\text{maxSymbolExposurePct}}{100}$:
   $$Q_{\text{sym}} = \max\left(0,\; \frac{E \times e_{\text{sym}} - N_{\text{sym}}}{P_e \times M}\right)$$
4. **Portfolio Exposure Constrained Size**:
   Given total portfolio notional $N_{\text{port}}$ and max portfolio exposure fraction $e_{\text{port}} = \frac{\text{maxPortfolioExposurePct}}{100}$:
   $$Q_{\text{port}} = \max\left(0,\; \frac{E \times e_{\text{port}} - N_{\text{port}}}{P_e \times M}\right)$$
5. **Final Approved / Clamped Size**:
   $$Q_{\text{raw}} = \min\left(Q_{\text{req}},\; Q_{\text{risk}},\; Q_{\text{sym}},\; Q_{\text{port}},\; Q_{\text{brokerMax}}\right)$$
   $$Q_{\text{approved}} = \left\lfloor \frac{Q_{\text{raw}}}{\Delta_{\text{inc}}} \right\rfloor \times \Delta_{\text{inc}}$$
   If $Q_{\text{approved}} < Q_{\text{brokerMin}}$, the order is **REJECTED** (`SIZE_BELOW_MINIMUM`).
6. **Daily Drawdown Ratio**:
   $$\text{DailyLossPct} = \max\left(0,\; \frac{-\text{DailyRealizedAndUnrealizedPnL}}{E_{\text{startOfDay}}}\right) \times 100$$
7. **Live Spread Percentage**:
   $$\text{SpreadPct} = \frac{\text{Ask} - \text{Bid}}{(\text{Ask} + \text{Bid}) / 2} \times 100$$
8. **Stop-Tightening Monotonicity Invariant** (for position modification):
   - For `BUY`: $P_{s,\text{new}} \ge P_{s,\text{old}}$ (or non-null initial stop added).
   - For `SELL`: $P_{s,\text{new}} \le P_{s,\text{old}}$.
   Widening risk on an open automated position is rejected.
