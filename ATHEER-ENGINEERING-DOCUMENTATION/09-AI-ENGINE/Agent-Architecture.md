# Analytical Agent Architecture & Sandboxing

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-AI-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (LLM Advisory implemented in `server/aiAdvisory.ts`; multi-agent tools `DEFERRED`) |
| **Date** | `2026-11-30` |

---

## 1. Sandboxed Advisory Pattern

Analytical agents (Market Regime Narrator, Strategy Post-Mortem Reviewer, Anomaly Explainer) are strictly read-only consumers of `MarketIntelligenceSnapshot`, backtest reports, and sanitized audit summaries.

| Agent Constraint | Enforcement Mechanism |
| :--- | :--- |
| No execution privilege | Zero imports of `executionGateway` or `capitalClient` inside `server/aiAdvisory.ts` |
| No credential visibility | Broker keys, `CST`, and user PII scrubbed before prompt construction |
| Deterministic fallback | Timeout or missing `GEMINI_API_KEY` falls back cleanly to rule-based summary |
| Auditability | Every advisory output records prompt context hash, model name, confidence, and timestamp |
