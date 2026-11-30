# Quantitative Analysis & Regime Classification Engine

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-002` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/marketIntelligence.ts` & `server/indicators.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Diagram 9 — Quantitative Analysis Pipeline

```mermaid
flowchart TB
    CANDLES["Normalized OHLCV Candle Series\n+ Live Bid/Ask Spread Snapshot"] --> IND["Modular Indicator Library\n(server/indicators.ts)"]

    subgraph INDICATORS["15 Quantitative Feature Groups"]
        TREND["Trend: SMA, EMA, KAMA, Supertrend, ADX"]
        MOM["Momentum: RSI, MACD, Stochastic, CCI"]
        VOL["Volatility & Micro: ATR(14), Bollinger, Z-Score"]
        FLOW["Flow & Structure: VWAP, OBV, BOS / CHoCH"]
    end

    IND --> INDICATORS
    INDICATORS --> REGIME["Deterministic Regime Classifier\n(classifyMarketRegime)"]
    REGIME -->|"TRENDING / RANGING / HIGH_VOLATILITY\nLOW_LIQUIDITY / ABNORMAL"| SNAP["MarketIntelligenceSnapshot\n(Scores + Metrics + Direction)"]
    SNAP --> ORCH["Central Strategy Orchestrator\n(Regime Gating)"]
    SNAP --> LIFE["TradeLifecycleEngine\n(ABNORMAL Invalidation Check)"]
    SNAP --> AI["AIAdvisoryService\n(Context Input Only)"]
```

---

## 2. Authoritative Mathematical Definitions

Let close series be $C_t$, high $H_t$, low $L_t$, volume $V_t$.

1. **Simple Moving Average ($\text{SMA}_n$)**:
   $$\text{SMA}_n(t) = \frac{1}{n}\sum_{i=0}^{n-1} C_{t-i}$$
2. **Exponential Moving Average ($\text{EMA}_n$)**:
   $$\text{EMA}_n(t) = \alpha C_t + (1 - \alpha)\text{EMA}_n(t-1), \quad \alpha = \frac{2}{n+1}$$
3. **Kaufman Adaptive Moving Average ($\text{KAMA}$)**:
   $$\text{ER}_t = \frac{|C_t - C_{t-n}|}{\sum_{i=0}^{n-1}|C_{t-i} - C_{t-i-1}|}, \quad \text{SC}_t = \left[\text{ER}_t(\text{fast}-\text{slow})+\text{slow}\right]^2$$
   $$\text{KAMA}_t = \text{KAMA}_{t-1} + \text{SC}_t (C_t - \text{KAMA}_{t-1})$$
4. **Volume Weighted Average Price ($\text{VWAP}$)**:
   $$\text{TP}_t = \frac{H_t + L_t + C_t}{3}, \quad \text{VWAP}_t = \frac{\sum_{i=1}^t \text{TP}_i V_i}{\sum_{i=1}^t V_i}$$
5. **Relative Strength Index ($\text{RSI}_{14}$)**:
   $$\text{RS}_t = \frac{\text{AvgGain}_t}{\text{AvgLoss}_t}, \quad \text{RSI}_t = 100 - \frac{100}{1 + \text{RS}_t}$$
6. **MACD $(12, 26, 9)$**:
   $$\text{MACD}_t = \text{EMA}_{12}(C)_t - \text{EMA}_{26}(C)_t, \quad \text{Signal}_t = \text{EMA}_9(\text{MACD})_t, \quad \text{Hist}_t = \text{MACD}_t - \text{Signal}_t$$
7. **Average True Range ($\text{ATR}_{14}$)**:
   $$\text{TR}_t = \max\left(H_t - L_t,\; |H_t - C_{t-1}|,\; |L_t - C_{t-1}|\right), \quad \text{ATR}_t = \text{WilderEMA}_{14}(\text{TR})_t$$
8. **Bollinger Bands $(20, 2)$ & BandWidth**:
   $$\text{Mid}_t = \text{SMA}_{20}(C)_t, \quad \text{Upper/Lower}_t = \text{Mid}_t \pm 2\sigma_{20}(C)_t, \quad \text{BW}_t = \frac{\text{Upper}_t - \text{Lower}_t}{\text{Mid}_t} \times 100$$
9. **Average Directional Index ($\text{ADX}_{14}$)**:
   Derived from smoothed $+DI_{14}$, $-DI_{14}$, and $DX_t = 100 \cdot \frac{|+DI_t - -DI_t|}{+DI_t + -DI_t}$.
10. **Stochastic Oscillator $(14, 3)$**:
    $$\%K_t = 100 \cdot \frac{C_t - \min(L_{t-13..t})}{\max(H_{t-13..t}) - \min(L_{t-13..t})}, \quad \%D_t = \text{SMA}_3(\%K)_t$$
11. **Commodity Channel Index ($\text{CCI}_{20}$)**:
    $$\text{CCI}_t = \frac{\text{TP}_t - \text{SMA}_{20}(\text{TP})_t}{0.015 \cdot \text{MeanDeviation}_{20}(\text{TP})_t}$$
12. **Supertrend $(10, 3.0)$**:
    $$\text{Bands} = \frac{H_t + L_t}{2} \pm 3.0 \cdot \text{ATR}_{10,t}$$
    with directional trailing flip on candle close breach.
13. **On-Balance Volume ($\text{OBV}$)**:
    $$\text{OBV}_t = \text{OBV}_{t-1} + \text{sign}(C_t - C_{t-1}) V_t$$
14. **Return Z-Score ($Z_{20}$)**:
    $$r_t = \frac{C_t - C_{t-1}}{C_{t-1}}, \quad Z_t = \frac{r_t - \mu_{20}(r)}{\sigma_{20}(r)}$$
15. **Market Structure (BOS / CHoCH)**:
    Swing high/low pivot detection: Break of Structure (`BOS`) confirms trend continuation past prior swing; Change of Character (`CHoCH`) detects reversal breach against prevailing swing direction.

## 3. Regime Classification Rules (`classifyMarketRegime`)

- **`ABNORMAL`**: $|Z_t| \ge 3.5$ or live `spreadPct >= 0.8%` (triggers strategy pause & lifecycle invalidation checks).
- **`LOW_LIQUIDITY`**: Rolling volume collapse or abnormally thin bar range.
- **`TRENDING`**: `ADX >= 24` with directional EMA/Supertrend alignment.
- **`HIGH_VOLATILITY`**: `atrPct >= 1.5%` or rolling volatility spike without clean directional trend.
- **`RANGING`**: Default non-trending bounded state (`ADX < 24`).
