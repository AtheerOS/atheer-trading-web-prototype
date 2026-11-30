# ML Model Lifecycle & Anti-Overfitting Governance

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-AI-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Phase 6+ Deferred — Not Yet Implemented or Trained) |
| **Date** | `2026-11-30` |

---

## 1. Truthfulness Declaration

No supervised or reinforcement learning models are currently trained or serving live predictions in the active runtime. This document specifies the Phase 6 engineering standard before any ML model may score signals in DEMO.

## 2. Mandatory ML Lifecycle Pipeline

1. **Point-in-Time Feature Extraction**: Features constructed strictly using historical information $\le t$ (zero lookahead leakage).
2. **Purged Walk-Forward Cross-Validation**: Embargo gaps between train and test folds to avoid autocorrelation leakage across overlapping candles.
3. **Out-of-Sample & Stress Evaluation**: Model must outperform naive regime baseline net of spread/slippage across >= 3 market volatility regimes.
4. **Shadow Mode Validation**: Newly registered models emit scores logged to `ai_decisions` in silent shadow mode for >= 14 DEMO days before surfacing in advisory UI.
5. **Drift & Rollback**: Population Stability Index (`PSI > 0.25`) or Brier calibration degradation automatically disables model scoring and reverts to deterministic indicators.
