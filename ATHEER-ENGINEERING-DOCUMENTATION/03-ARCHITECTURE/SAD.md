# Software Architecture Document (SAD) — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-ARC-001` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` (Core Modular Monolith `IMPLEMENTED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Software Architect |
| **Dependencies** | `SRS.md`, `Foundational-Platform-Specification.md` |
| **Related Documents** | `Component-Architecture.md`, `Deployment-Architecture.md`, `Technology-Selection.md`, `ADR-*` |

---

## 1. Architectural Alternative Evaluation & Decision

| Pattern | Fit for ATHEER | Trade-Offs | Decision |
| :--- | :--- | :--- | :--- |
| **Modular Monolith + Domain Boundaries (Selected)** | **Optimal** | Single-digit ms in-process Risk Lock (`withRiskLock`), atomic ledger synchronization, zero distributed network hops between Market Data -> Strategy -> Risk -> OMS, simple deployment. Requires strict module discipline. | `APPROVED` (Demo Core) / `PROPOSED` (Prod) |
| **Early Microservices (Kafka + 7 Services)** | Over-engineered | Introduces eventual consistency hazards during rapid market ticks, distributed lock overhead on exposure reservations, high ops cost for a private owner platform. | `REJECTED` for Phases 1–7 |
| **Event-Driven Domain Core (Internal Bus + Outbox)** | Complementary | Inside the modular monolith, state changes publish deterministic WebSocket fan-out events (`quote`, `candle`, `strategies`, `orders`, `risk`, `intelligence`, `lifecycle`, `reconciliation`). | `IMPLEMENTED` |

---

## 2. Architectural Principles & Boundaries

1. **Strict Server Authority:** Browser clients hold zero broker secrets, zero risk bypass paths, and zero direct Capital.com API access.
2. **Single Execution Funnel:** Every opening/closing/modifying action flows through the Central Risk Engine & OMS inside `TradingSession`.
3. **Domain Isolation:** `CapitalRestClient`/`CapitalStreamClient` insulate domain models (`OrderLedgerRecord`, `PositionRecord`, `MarketIntelligenceReport`) from Capital.com wire DTOs.
4. **CQRS Separation (Light):** Command mutations (`POST /api/orders/*`, `PUT /api/positions/*`) execute serially under `withRiskLock` / rate limiters, while high-frequency telemetry streams asynchronously via WebSockets (`wsClients`).

---

## 3. Diagram 3 — High-Level Architecture Diagram

```mermaid
flowchart LR
    subgraph Browser["Web Workstation (React 19 + TS + Tailwind + Lightweight Charts)"]
        UI["7 Trading Workspaces"]
        API["REST Client (Bearer Token)"]
        WSC["WS Subscriber (/ws)"]
        FB["Firebase Client SDK (Google Sync)"]
    end

    subgraph Server["ATHEER Modular Monolith (Express + Node.js / TS on Port 3000)"]
        GW["HTTP/WS API Gateway (server.ts)"]
        SM["SessionManager (RAM Token Store)"]
        MD["Market Data & 40-Stream Budgeter"]
        QE["Quant Indicators & Market Intelligence"]
        SO["Central Strategy Orchestrator"]
        RE["Central Risk Engine (withRiskLock)"]
        OMS["Order Management System & Confirm Poller"]
        LE["Trade Lifecycle Engine"]
        REC["Broker Reconciliation Service"]
        AIA["AI Advisory Service (Gemini)"]
        CA["Capital.com REST/WS Adapter"]
    end

    subgraph External["External Services"]
        CAP["Capital.com API (DEMO / Locked LIVE)"]
        GEM["Gemini API (Server Key Only)"]
        FS["Cloud Firestore / Target PostgreSQL 16"]
    end

    UI --> API & WSC
    UI <--> FB
    API --> GW
    WSC <--> GW
    GW --> SM --> RE --> OMS --> CA
    SO --> RE
    LE --> OMS
    MD --> QE --> SO & LE & AIA
    OMS --> REC --> CA
    CA <--> CAP
    AIA <--> GEM
    FB <--> FS
```

---

## 4. Failure-Handling, Scalability & Disaster Recovery Strategy

- **Failure Handling:** API rate limiters (`9 req/s` general, `120 ms` execution gap), bounded WS reconnect (`2.5s`), deal confirmation retry (`5x` exponential backoff), `UNRESOLVED` quarantine preventing duplicate order retries, fail-closed Risk Engine.
- **Scalability Strategy:** Vertical scaling handles single-owner multi-strategy execution (`< 40` WS streams, `6` priority epics per 5s cycle). Future scaling isolates heavy Python ML training / backtesting jobs into an asynchronous worker queue (`Phase 6+`) while keeping a single active leader instance for Risk/OMS.
- **Disaster Recovery:** Target RPO `<= 1 min` (PostgreSQL continuous archiving + Firestore workspace backup), RTO `<= 5 min` with mandatory boot-time `runReconciliation()` against Capital.com before re-arming strategies.
