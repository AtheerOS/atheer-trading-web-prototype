# Requirements Traceability Matrix (RTM) — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-REQ-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` / Core Matrix `VERIFIED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Systems Engineering & QA Lead |
| **Dependencies** | `Functional-Requirements.md`, `Non-Functional-Requirements.md` |
| **Related Documents** | `Component-Architecture.md`, `Verification-Matrix.md` |

---

| Req ID | PRD Objective | Architectural Component | Code / Spec Reference | Verification Method / Evidence | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-001` | Broker Auth | Broker Adapter | `server/capitalClient.ts` (`authenticate`) | `tradingCore.test.ts` Test #2 (`401` invalid key + RSA key test) | `VERIFIED` (Mock) |
| `FR-002` | Env Separation | TopBar + SessionManager | `server.ts`, `src/components/TopBar.tsx` | Live `ping-endpoint` check + `LIVE` server guard test #8 | `VERIFIED` |
| `FR-003` | Session Liveness | Session Keepalive Loop | `server/tradingCore.ts` (`performKeepalive`) | `ping` interval `< 240s` code review | `IMPLEMENTED` |
| `FR-004` | Market Explorer | Broker Adapter + Markets UI | `server/capitalClient.ts`, `MarketsWorkspace.tsx` | HTTP routes `/api/markets*` compiled & linted | `IMPLEMENTED` |
| `FR-005` | Streaming Cap | Subscription Manager | `server/tradingCore.ts` (`recomputeStreamSubscriptions`) | Priority queue capped at `40` epics | `IMPLEMENTED` |
| `FR-006` | Charting | Terminal Workspace | `TerminalWorkspace.tsx`, `POST /api/chart/select` | Vite build + TypeScript strict check | `IMPLEMENTED` |
| `FR-007` | Quant Engine | Quantitative Analyzer | `server/indicators.ts` (`v2.0.0`) | `tradingCore.test.ts` Tests #1 & #9 | `VERIFIED` |
| `FR-008` | Regime Detection | Market Intelligence | `server/marketIntelligence.ts` | `tradingCore.test.ts` Test #10 (`TRENDING` & `ABNORMAL`) | `VERIFIED` |
| `FR-009` | Correlations | Market Intelligence | `server/marketIntelligence.ts` | Integrated in `computeIntelligenceForEpic()` | `IMPLEMENTED` |
| `FR-010` | Multi-Strategy | Strategy Studio | `server.ts`, `StrategiesWorkspace.tsx` | CRUD + versioning + `armed=false` default | `IMPLEMENTED` |
| `FR-011` | Backtesting | Backtest Engine | `server/strategyOrchestrator.ts` (`runStrategyBacktest`) | `tradingCore.test.ts` Test #12 (deterministic metrics) | `VERIFIED` |
| `FR-012` | Orchestration | Strategy Orchestrator | `server/strategyOrchestrator.ts` | `tradingCore.test.ts` Test #11 (conflict, corr cap, suspend) | `VERIFIED` |
| `FR-013` | Advisory AI | AI Advisory Service | `server/aiIntelligence.ts`, `MarketIntelligenceWorkspace.tsx` | Server-side schema-validated `@google/genai` | `IMPLEMENTED` |
| `FR-014` | Cloud Sync | Firestore Store + Hydrate | `src/lib/firestoreStore.ts`, `POST /api/workspace/hydrate` | `firestore.rules.test.ts` + `eslint` | `IMPLEMENTED` / Rules `VERIFIED` |
| `FR-015` | ACID Ledger | PostgreSQL Target DB | `04-DATABASE/Database-Design.md` | SQL DDL specified; PG deployment Phase 8 | `SPECIFIED` |
| `TRD-001..005` | Execution & OMS | Central OMS + Adapter | `server/tradingCore.ts` (`executeThroughRiskAndOms`) | `tradingCore.test.ts` Tests #3, #4, #6, #7 | `VERIFIED` (Mock) |
| `TRD-006` | Reconciliation | Reconciliation Engine | `server/tradingCore.ts` (`runReconciliation`) | `tradingCore.test.ts` Tests #3, #7 | `VERIFIED` (Mock) |
| `TRD-007..010` | Trade Lifecycle | Lifecycle Engine | `server/tradeLifecycle.ts`, `OrdersPositionsWorkspace.tsx` | `tradingCore.test.ts` Test #13 (`TIGHTEN_STOP` & `CLOSE_INVALIDATED`) | `VERIFIED` (Mock) |
| `RSK-001` | LIVE Guard | Risk & Server Policy | `server/tradingCore.ts` (`assertLiveMutationAllowed`) | `tradingCore.test.ts` Tests #8 & #13 | `VERIFIED` |
| `RSK-002..012` | Pre-Trade Risk | Central Risk Engine | `server/tradingCore.ts` (`withRiskLock`) | `tradingCore.test.ts` Tests #5, #6 | `VERIFIED` |
| `SEC-001..006` | Security | Auth, Input, Firestore Rules | `firestore.rules`, `server.ts`, `src/lib/api.ts` | `eslint firestore.rules` (0 errors) + `firestore.rules.test.ts` | `VERIFIED` |
| `NFR-003` | Rate Limits | CapitalRestClient | `SlidingWindowRateLimiter` (`server/capitalClient.ts`) | `9 req/s` general, `120 ms` gap execution | `IMPLEMENTED` |
