# ADR-005: Advisory-Only AI/ML Intelligence Boundary

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-005` |
| **Status** | `APPROVED` (`IMPLEMENTED` in `server/aiAdvisory.ts`; ML models `SPECIFIED`) |
| **Date** | `2026-11-30` |

---

## 1. Context

Large Language Models (Gemini) and future ML models provide rich market-regime narration, parameter diagnostics, and anomaly context, but non-deterministic generative outputs cannot safely dictate position sizing, override risk constraints, or trigger direct broker orders.

## 2. Decision

Strictly isolate all AI/ML components (`server/aiAdvisory.ts` using `@google/genai` server-side only, plus future ML scoring pipelines) into an **Advisory-Only** layer. AI outputs carry confidence scores, structured rationale, and timestamp metadata (`AIAdvisoryRecord`), are displayed on the workstation (`Intelligence` / `AI Advisory` tab), and **never** have write access to `ExecutionGateway`, `OrderManager`, or `RiskPolicy` overrides.

## 3. Consequences

- **Positive**: Eliminates hallucination-driven trading losses, keeps `GEMINI_API_KEY` exclusively server-side, and preserves deterministic auditability of all trades.
- **Negative**: Users must explicitly review and adopt any AI parameter suggestion before editing strategy configurations.
