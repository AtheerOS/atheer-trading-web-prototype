# AI & ML Subsystem Architecture (Advisory-Only)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-AI-001` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/aiAdvisory.ts` via `@google/genai`) + `SPECIFIED` (Phase 6+ ML Pipeline) |
| **Date** | `2026-11-30` |

---

## 1. Strict Advisory Boundary (`ATH-ADR-005`)

AI and ML components operate strictly as **Advisory Intelligence**. They synthesize quantitative metrics, regime classifications, and anomaly patterns into human-readable briefings (`AIAdvisoryRecord` with `advisoryOnly: true`). AI components hold **zero references** to `ExecutionGateway`, `CentralRiskEngine.approve()`, or broker order submission methods.

## 2. Diagram 10 — AI Subsystem Architecture

```mermaid
flowchart TB
    QUANT["MarketIntelligenceSnapshot\n(Regime + 15 Indicators + BOS/CHoCH)"] --> CTX["Advisory Context Builder\n(server/aiAdvisory.ts)"]
    STRAT["Strategy Config & Backtest Metrics"] --> CTX
    KEY["GEMINI_API_KEY\n(Server Process Env Only)"] --> GEM["Gemini Model API\n(@google/genai SDK)"]
    CTX --> GEM

    GEM --> PARSE["Structured Advisory Validator\n(advisoryOnly: true + Confidence)"]
    PARSE -->|"Broadcast ai_advisory"| UI["Workstation AI Advisory Panel\n(Read-Only Synthesis)"]

    subgraph PHASE6["Phase 6+ Supervised ML Pipeline (SPECIFIED / NOT YET BUILT)"]
        FEAT["Feature Store\n(PostgreSQL Candles + Indicators)"] --> TRAIN["Offline Walk-Forward Trainer\n(Regime & Signal Quality Classifier)"]
        TRAIN --> REG["Model Registry & Drift Monitor"]
        REG -.->|"Advisory Score Only"| CTX
    end

    PARSE -.->|"BLOCKED BY ARCHITECTURE"| NOEXEC["ExecutionGateway / OMS\n(NO DIRECT PATH)"]
```

## 3. Current Implemented vs. Deferred Capabilities

- **Implemented (`server/aiAdvisory.ts`)**: `POST /api/intelligence/ai-advisory` generates structured regime commentary, key technical risks, and parameter review suggestions with `advisoryOnly: true` and deterministic fallback if `GEMINI_API_KEY` is absent.
- **Deferred (`SPECIFIED` for Phase 6+)**: Offline LightGBM/XGBoost signal-quality and regime-probability models, walk-forward training pipelines, and PSI feature drift monitoring.
