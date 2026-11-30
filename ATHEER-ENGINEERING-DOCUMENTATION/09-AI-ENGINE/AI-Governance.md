# AI Governance, Guardrails & Compliance

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-AI-004` |
| **Version** | `1.0.0` |
| **Status** | `APPROVED` (Policy Baseline) / `IMPLEMENTED` (`advisoryOnly: true` enforcement) |
| **Date** | `2026-11-30` |

---

## 1. Non-Negotiable AI Safety Rules

1. **Human-in-the-Loop Policy**: AI recommendations never automatically arm strategies, modify `RiskPolicy`, or bypass `CentralRiskEngine`.
2. **Explainability Requirement**: Every `AIAdvisoryRecord` cites concrete observed metrics (`ADX`, `RSI`, `ATR%`, `Z-score`, `Regime`) rather than opaque claims.
3. **Zero Hallucinated Execution State**: Broker positions, balances, and fills displayed in UI come exclusively from Capital.com reconciled state—never from LLM output.
4. **Rate & Cost Ceiling**: Server-side rate limiting prevents excessive Gemini API invocations during volatile tick bursts.
