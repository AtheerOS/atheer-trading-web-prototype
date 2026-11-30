# 10-Phase Implementation Roadmap (Phases 0–9)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-IMP-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Phases 0–4 Core `IMPLEMENTED`; Phase 4 Live DEMO `BLOCKED`; Phases 5–9 Scheduled) |
| **Date** | `2026-11-30` |

---

## 1. Phase Progression & Current Reality

| Phase | Title | Scope | Current Status |
| :--- | :--- | :--- | :--- |
| **Phase 0** | Foundations & Governance | Vision, Foundational Spec, PRD, SRS, SAD, ADRs (`Gates A–E`) | `PROPOSED` (Complete Docs Ready) |
| **Phase 1** | Core Workstation & Broker Proxy | Express 4 + React 19 SPA, Server-Side Capital.com REST/WS Adapter, LIVE Lock | `IMPLEMENTED` & `VERIFIED` |
| **Phase 2** | Central Risk Engine & OMS | 11-Gate Fail-Closed Risk Engine, Idempotency, Confirm Poll, Reconcile, Kill Switch | `IMPLEMENTED` & `VERIFIED` (Mock) |
| **Phase 3** | Quant Intelligence & Trade Lifecycle | 15 Indicators, Regime Classifier, 5 Strategy Templates, Orchestrator, Backtester, Lifecycle | `IMPLEMENTED` & `VERIFIED` (Mock) |
| **Phase 4** | End-to-End Live DEMO Acceptance | Real Capital.com DEMO Login + Min-Size Order + Confirm + Close + Reconcile (`Gate F`) | `BLOCKED` (Needs Owner DEMO Key) |
| **Phase 5** | Authoritative PostgreSQL 16 Cutover | Cloud SQL PG 16, 26 tables, partition automation, dual-write cutover | `SPECIFIED` |
| **Phase 6** | Supervised ML & Walk-Forward Quant | Feature store, walk-forward OOS validation, shadow ML scoring, PSI drift guard | `DEFERRED` |
| **Phase 7** | Extended DEMO Soak & Paper Autonomy | >= 72h continuous DEMO multi-strategy + lifecycle soak testing | `DEFERRED` |
| **Phase 8** | Production Hardening & DR (`Gate G`) | Secret Manager, penetration scan, PITR DR drill, observability alerts | `DEFERRED` |
| **Phase 9** | Controlled Live Authorization (`Gate H`) | Dedicated LIVE API key, strict LIVE caps, signed Owner consent, `CAP_ALLOW_LIVE_TRADING=true` | `BLOCKED` |

## 2. Diagram 26 — Development Roadmap Dependency Diagram

```mermaid
flowchart LR
    P0["Phase 0\nDocs & Gates A-E"] --> P1["Phase 1\nBroker Proxy & UI\n(IMPLEMENTED)"]
    P1 --> P2["Phase 2\nRisk Engine & OMS\n(VERIFIED Mock)"]
    P2 --> P3["Phase 3\nQuant, Orchestrator & Lifecycle\n(VERIFIED Mock)"]
    P3 --> P4["Phase 4 / Gate F\nLive DEMO Verification\n(NEXT MILESTONE)"]
    P4 --> P5["Phase 5\nPostgreSQL 16 ACID Store"]
    P5 --> P6["Phase 6\nML & Walk-Forward Quant"]
    P5 --> P7["Phase 7\n72h DEMO Soak Test"]
    P6 & P7 --> P8["Phase 8 / Gate G\nSecurity & DR Readiness"]
    P8 --> P9["Phase 9 / Gate H\nOwner LIVE Sign-Off\n(LOCKED)"]
```
