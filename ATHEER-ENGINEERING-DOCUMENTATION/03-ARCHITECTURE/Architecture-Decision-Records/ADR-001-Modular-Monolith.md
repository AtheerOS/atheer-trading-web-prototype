# ADR-001: Modular Monolith with Clear Internal Service Boundaries

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-001` |
| **Status** | `PROPOSED` (Core pattern `IMPLEMENTED` in `server/` + `server.ts`) |
| **Date** | `2026-11-30` |
| **Supersedes** | None |

---

## 1. Context

ATHEER Trading Pro requires low-latency synchronous coordination across Market Data Subscription, Quantitative Regime Classification, Central Strategy Orchestration, Central Risk Engine validation, Order Management System (OMS), Trade Lifecycle Engine, and Broker Reconciliation. Early-stage microservices would introduce network serialization overhead, distributed transaction complexity, and operational fragility for a private owner-operated trading platform.

## 2. Decision

Adopt a **Modular Monolith** in Node.js + TypeScript (`server.ts` hosting modular domain services under `server/`) with strictly enforced interface boundaries between Market Data, Intelligence, Strategy, Risk, Execution/OMS, Lifecycle, AI Advisory, and Broker Adapter layers.

## 3. Consequences

- **Positive**: Deterministic in-process state coordination (`server/sessionManager.ts`), zero inter-service RPC latency along the critical Risk -> OMS -> Broker path, unified testing (`tests/tradingCore.test.ts`), and single-container deployment on Google Cloud Run / Docker.
- **Negative**: CPU-intensive quantitative backtesting or Phase 6+ ML training must be offloaded to dedicated worker threads or external Python/Vertex training jobs so the Node.js event loop stays responsive (< 50 ms p99).
- **Evolution Path**: Each domain module owns an explicit TypeScript interface; heavy workloads (ML inference/training, historical ticks ingestion) can later be extracted behind message queues (`Redis Streams` / `Pub/Sub`) without changing Strategy or Risk contracts.
