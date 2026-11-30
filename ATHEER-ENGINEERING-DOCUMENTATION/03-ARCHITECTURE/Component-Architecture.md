# Component & Backend Architecture — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-ARC-003` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Core Modules) / `SPECIFIED` (PG Repository Adapter) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Principal Software Architect |
| **Dependencies** | `SAD.md` |
| **Related Documents** | `Trading-Engine/*`, `Risk-Engine-Specification.md` |

---

## 1. Diagram 4 — Logical Component Architecture

```mermaid
flowchart TB
    subgraph Presentation["Presentation Layer (React SPA)"]
        T["Terminal & Charts"]
        M["Market Explorer & Intelligence"]
        S["Strategy Studio & Backtester"]
        O["Orders, Positions & Lifecycle UI"]
        R["Risk & Reconciliation Center"]
    end

    subgraph Application["Application Orchestration Layer (server.ts + TradingSession)"]
        AuthMod["Broker Session & Auth Handler"]
        StreamMgr["40-Stream Priority Manager"]
        Cycle["5s Autonomous Engine Loop"]
        Hydrator["Workspace Cloud Hydrator"]
    end

    subgraph Domain["Core Trading & Risk Domain"]
        Quant["Quantitative Indicator Engine (indicators.ts)"]
        Intel["Market Intelligence & Regime (marketIntelligence.ts)"]
        Orch["Strategy Orchestrator & Backtester (strategyOrchestrator.ts)"]
        Risk["Central Risk Authority (withRiskLock)"]
        OMS["OMS Ledger & Confirm Poller"]
        Life["Trade Lifecycle Manager (tradeLifecycle.ts)"]
        Recon["Reconciliation Engine"]
    end

    subgraph Infrastructure["Infrastructure & Adapters"]
        CapRest["CapitalRestClient"]
        CapWs["CapitalStreamClient"]
        Gemini["AiAdvisoryAdapter (aiIntelligence.ts)"]
        Store["Firestore Sync / Target PostgreSQL Repo"]
    end

    Presentation <--> Application
    Application --> Domain
    Orch --> Risk --> OMS --> CapRest
    Life --> OMS
    Cycle --> Intel & Orch & Life
    StreamMgr --> CapWs
    Intel --> Gemini
    Application <--> Store
```

---

## 2. Diagram 7 — Backend Module Dependency Architecture

```mermaid
flowchart LR
    Srv["server.ts<br/>Express Routes + WS Upgrade"] --> Core["server/tradingCore.ts<br/>SessionManager & TradingSession"]
    Core --> Client["server/capitalClient.ts<br/>CapitalRestClient & CapitalStreamClient"]
    Core --> Ind["server/indicators.ts<br/>Modular Indicators & 8 Templates"]
    Core --> MI["server/marketIntelligence.ts<br/>Regimes, Anomalies, Correlations"]
    Core --> SO["server/strategyOrchestrator.ts<br/>Conflict, Affinity, Backtester"]
    Core --> TL["server/tradeLifecycle.ts<br/>Thesis Health, Trailing, Invalidation Exit"]
    Core --> AI["server/aiIntelligence.ts<br/>@google/genai Structured Advisory"]
    SO --> Ind
    MI --> Ind
```

---

## 3. Module Ownership Matrix

| File | Responsibility | Forbidden Responsibilities |
| :--- | :--- | :--- |
| `server.ts` | HTTP routing, input validation, Bearer session extraction, WS upgrade, Vite/static serving. | Direct Capital.com HTTP construction, risk math, indicator calculation. |
| `server/capitalClient.ts` | RSA password encryption, Capital.com REST/WS protocol, rate limiting, response DTO normalization. | Risk decisions, strategy evaluation, reading local risk policy. |
| `server/indicators.ts` | Pure mathematical indicator & strategy template evaluation (`v2.0.0`). | Network calls, order submission, mutable global state. |
| `server/marketIntelligence.ts` | Pure regime classification, anomaly detection, MTF summary, cross-asset Pearson correlation. | Direct execution or modifying policies. |
| `server/strategyOrchestrator.ts` | Regime compatibility gating, conflict blocking, correlation cap, deterministic backtesting. | Bypassing Risk Engine, direct REST execution. |
| `server/tradeLifecycle.ts` | Pure per-position thesis scoring and stop tightening / invalidation planning. | Direct REST calls without `TradingSession` governance. |
| `server/aiIntelligence.ts` | Schema-constrained Gemini advisory briefing (`@google/genai`). | Generating raw broker payloads or auto-executing trades. |
| `server/tradingCore.ts` | Stateful session orchestration, `withRiskLock`, OMS ledger, deal confirmation, reconciliation, WS fan-out. | Exposing secrets in `getSnapshot()`. |
