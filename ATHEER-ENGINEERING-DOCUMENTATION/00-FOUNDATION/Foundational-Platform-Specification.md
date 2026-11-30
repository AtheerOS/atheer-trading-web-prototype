# Foundational Platform Specification — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-FND-002` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` (Hybrid Demo Runtime `IMPLEMENTED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Systems Architect & Principal Software Engineer |
| **Dependencies** | `Project-Vision.md`, `Engineering-Governance.md` |
| **Related Documents** | `PRD.md`, `SRS.md`, `SAD.md`, `Capital-Com-Integration.md`, `Risk-Engine-Specification.md` |

---

## 1. Executive Technical Summary

This standalone specification establishes the complete end-to-end engineering blueprint for **ATHEER Trading Pro**, bridging the foundational product specification directly to the implemented React/TypeScript/Express codebase and the target PostgreSQL production architecture.

### Current Codebase Alignment vs. Target Production State

| Subsystem | Current Repository State (`2026-11-30`) | Target Production Architecture |
| :--- | :--- | :--- |
| **Web Workstation UI** | `IMPLEMENTED`: React 19, TypeScript, Tailwind CSS v4, TradingView Lightweight Charts v5, 7 Workspaces (`src/components/*`). | Hardened CSP/MFA, real-time notifications center, full backtest & attribution analytics. |
| **Application Backend** | `IMPLEMENTED`: Express 4 + TypeScript (`server.ts`, `server/*`) running HTTP/WS on port 3000. | Modular monolith with graceful shutdown, worker separation for heavy ML/backtesting. |
| **Broker Integration** | `IMPLEMENTED`: `CapitalRestClient` + `CapitalStreamClient` (`server/capitalClient.ts`) with RSA encryption, sliding-window rate limiters, 40-stream budget, `confirmDeal`. | Multi-account persistence, connection circuit breakers, live Capital.com DEMO/LIVE audit telemetry. |
| **Persistence Layer** | `IMPLEMENTED`: Firebase/Firestore (`firestore.rules` verified & deployed) for client workspace sync + in-memory server ledger with hydration (`POST /api/workspace/hydrate`). | Primary **PostgreSQL 16** ACID transactional store (`NUMERIC(20,8)` precision, append-only ledger/audits) + Redis cache/locks. |
| **Risk Engine** | `IMPLEMENTED`: Fail-closed pre-trade boundary (`executeThroughRiskAndOms`) with mutex reservation, staleness check, SL/TP geometry, daily loss & exposure caps. | Extended margin-utilization checks, ATR-normalized per-trade sizing (`% equity risk`), drawdown circuit breaker. |
| **OMS & Reconciliation** | `IMPLEMENTED`: Idempotent order ledger, explicit state machine (`PENDING_RISK` -> `UNRESOLVED`/`CONFIRMED`), broker sync reconciliation (`runReconciliation`). | Persistent PG outbox, scheduled mismatch auto-halt, transaction-level realized P&L ledger. |
| **AI Subsystem** | `IMPLEMENTED`: Server-side Gemini structured advisory (`server/aiIntelligence.ts`, `gemini-4-hydrogen`), schema-validated, non-executing. | Offline Python ML pipeline (regime classifier, drift detection) + LLM advisory briefing. |

---

## 2. Diagram 1 — Product Ecosystem Context Diagram

```mermaid
flowchart TB
    Owner["Platform Owner / Trader<br/>(HTTPS Browser Workstation)"]
    Auth["Identity Provider & MFA<br/>(Firebase Auth / OIDC)"]
    Atheer["ATHEER Trading Pro Platform<br/>(Web SPA + Autonomous Server Engine)"]
    CapRest["Capital.com Open API REST<br/>demo-api-capital / api-capital"]
    CapWs["Capital.com Streaming WebSocket<br/>wss://api-streaming-capital.backend-capital.com"]
    DB["Transactional Persistence<br/>(PostgreSQL Target / Firestore Cloud Sync)"]
    AI["Advisory AI Model API<br/>(Server-Side Gemini API)"]
    Alert["Alerting & Observability<br/>(Logs, Metrics, Webhook Alerts)"]

    Owner -->|"HTTPS / WSS (Zero Broker Secrets)"| Atheer
    Owner -->|"OAuth2 / MFA Sign-In"| Auth
    Auth -->|"Verified JWT Token"| Atheer
    Atheer -->|"RSA Auth, Orders, Positions, Confirms"| CapRest
    CapWs -->|"Real-Time Bid/Ask Ticks & OHLC"| Atheer
    Atheer -->|"Read/Write Ledger, Audits, Config"| DB
    Atheer -->|"Sanitized Telemetry Only (No Keys/PII)"| AI
    AI -->|"Structured JSON Advisory"| Atheer
    Atheer -->|"Health, Risk & Execution Alerts"| Alert
```

---

## 3. Non-Negotiable Architectural Invariants

1. **Zero Broker Secrets in Browser or Client Database:** Capital.com `API Key`, `Custom Password`, `CST`, and `X-SECURITY-TOKEN` exist exclusively in server RAM (and KMS-encrypted vault in Phase 8+). They are never returned by any `/api/*` endpoint, logged to stdout, or stored in Firestore/localStorage.
2. **Single Governed Execution Path:** Every order—manual UI click, algorithmic strategy crossover, or lifecycle trailing/invalidation action—routes exclusively through the server-side **Central Risk Engine (`withRiskLock`) -> OMS Ledger -> Capital.com Adapter -> `GET /api/v1/confirms/{dealReference}` -> Portfolio Reconciliation**.
3. **Fail-Closed Risk Authority:** Missing live quotes, stale feeds (`> maxFeedStalenessMs`), WebSocket disconnection, reconciliation mismatch (when policy enabled), invalid SL/TP geometry, or active Kill Switch immediately reject execution (`state = REJECTED`) prior to any broker dispatch.
4. **No Blind Retries on Uncertain Broker Outcomes:** Network timeouts or 5xx/404 confirmation failures mark the order `UNRESOLVED`, preserve `reservedExposure` against portfolio capacity, and await `runReconciliation()`.
5. **Dual-Layer LIVE Lock:** Switching UI environment to `live` is permitted only for inspection unless server environment variable `CAP_ALLOW_LIVE_TRADING === 'true'` AND Gate H Owner Authorization checks pass.
6. **Authentic Data Segregation:** Simulated/backtest series are strictly tagged and never injected into live order triggers or presented as live broker quotes.

---

## 4. End-to-End Platform Lifecycle Summary

| Stage | Primary Component | Governing Controls |
| :--- | :--- | :--- |
| 1. Connect & Authenticate | `CapitalRestClient.authenticate()` | RSA PKCS#1 password encryption; 10-min CST keepalive (`<240s` ping). |
| 2. Discover & Budget Streams | `TradingSession.initialize()` | Prioritized 40-instrument WS subscription cap (Active Chart -> Armed Strategies -> Open Positions -> Pinned Watchlist). |
| 3. Quantitative & Regime Engine | `server/indicators.ts`, `marketIntelligence.ts` | EMA/SMA/KAMA, RSI, MACD, ATR, ADX, Bollinger, Keltner, Supertrend, OBV, VWAP, Market Structure (BOS/CHoCH), Z-score regime classification (`TRENDING`, `RANGING`, `HIGH_VOLATILITY`, `LOW_VOLATILITY`, `REVERSAL`, `ABNORMAL`). |
| 4. Strategy Orchestration | `server/strategyOrchestrator.ts` | Regime affinity filter, abnormal market halt, opposing signal/position conflict lock, cross-asset Pearson correlation cap (`r >= 0.80`), negative backtest auto-suspension. |
| 5. Risk Authorization & OMS | `TradingSession.executeThroughRiskAndOms()` | Mutex lock, idempotency deduplication, exposure reservation, pre-trade audit trail. |
| 6. Broker Execution & Confirm | `CapitalRestClient` | Rate-limited `POST /positions` or `POST /workingorders` -> mandatory polling of `/confirms/{dealReference}`. |
| 7. Adaptive Lifecycle | `server/tradeLifecycle.ts` | Continuous thesis scoring (`0–100`), ATR/structure trailing stop tightening (`PUT /positions/{dealId}`), invalidation exits (`DELETE /positions/{dealId}`). |
| 8. Reconciliation & Audit | `TradingSession.runReconciliation()` | Reconciles broker positions/working orders and unresolved references against internal ledger. |

---

## 5. Gate Roadmap Overview

1. **Gates A–D (Documentation & Design Baseline):** Establish authoritative requirements, ADRs, PostgreSQL + API contracts, security threat model, and QA matrix.
2. **Gate E (Implementation Readiness):** Complete backlog and core modular monolith design.
3. **Gate F (Demo Trading Acceptance):** Execute and document verified end-to-end live Capital.com DEMO account orders (open -> confirm -> lifecycle/modify -> close -> reconcile).
4. **Gate G (Production Readiness):** PostgreSQL deployment, secrets vaulting, MFA, load/chaos testing, CI/CD, observability, and DR verification.
5. **Gate H (Live Trading Authorization):** Explicit Owner signature, approved capital/leverage/risk parameters, and controlled `CAP_ALLOW_LIVE_TRADING=true` activation.
