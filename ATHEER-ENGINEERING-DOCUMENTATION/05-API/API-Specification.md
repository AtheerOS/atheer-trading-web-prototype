# API Specification & Integration Architecture

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-API-001` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Routes in `/server.ts`) + `SPECIFIED` (Target Auth/Settings) |
| **Date** | `2026-11-30` |

---

## 1. API Design Principles

- **Base Path**: `/api` (served via Express 4 on port `3000`, TLS-terminated by Cloud Run / reverse proxy).
- **Authentication**:
  - Current Demo Baseline: `x-session-token` HTTP header issued by `POST /api/broker/connect` (`requireBrokerSession` middleware).
  - Target Production (`SPECIFIED`): Bearer Firebase/OIDC JWT + `x-session-token` binding (`ATH-SEC-004`).
- **Idempotency**: All order creation/modification endpoints accept an `idempotencyKey` (body or `Idempotency-Key` header) cached in `ExecutionGateway` / `orders.idempotency_key`.
- **Environment Guard**: Server rejects `environment: 'live'` order routes with HTTP `403 LIVE_TRADING_LOCKED` unless `CAP_ALLOW_LIVE_TRADING === 'true'`.

## 2. Diagram 19 — API Integration Diagram

```mermaid
flowchart LR
    UI["React Workstation SPA\n(src/services/api.ts)"] -->|"HTTPS JSON + x-session-token"| GW["Express API Router\n(server.ts)"]
    UI <-->|"WSS /ws?token=..."| WS["Server WS Bridge\n(server/wsManager.ts)"]

    GW -->|"Auth & Broker Connect"| SM["SessionManager\n(CST + X-SECURITY-TOKEN)"]
    GW -->|"Orders / Modify / Close"| RE["CentralRiskEngine\n(Fail-Closed Gate)"]
    RE -->|"Approved / Clamped"| EG["ExecutionGateway\n(Idempotency + Confirm)"]
    GW -->|"Strategies / Backtest"| SE["StrategyEngine & Orchestrator"]
    GW -->|"Intelligence & Regime"| MI["MarketIntelligenceEngine"]
    GW -->|"AI Context Request"| AI["AIAdvisoryService\n(@google/genai)"]
    GW -->|"Reconcile / Snapshot"| REC["Reconciliation & Workspace"]

    EG -->|"Capital.com REST API"| CAP["Capital.com REST\n(demo-api / api-capital)"]
    WS <-->|"Capital.com WS Stream\n(<= 40 epics)"| CAPWS["Capital.com WebSocket"]
    AI -->|"GEMINI_API_KEY (Server Only)"| GEM["Gemini API"]
```

## 3. Implemented vs. Target Endpoint Summary

| Domain | Implemented Routes (`/server.ts`) | Target Phase 5–8 Additions (`SPECIFIED`) |
| :--- | :--- | :--- |
| Broker Session | `GET /api/broker/ping-endpoint`, `POST /api/broker/connect`, `POST /api/broker/disconnect`, `PUT /api/broker/account` | `POST /api/auth/login`, `POST /api/auth/mfa`, `GET /api/auth/me` |
| Workspace & Reconcile | `GET /api/workspace/snapshot`, `POST /api/workspace/hydrate`, `POST /api/reconcile` | `GET /api/notifications`, `POST /api/notifications/:id/ack` |
| Markets & Charts | `GET /api/markets`, `GET /api/markets/navigation`, `GET /api/markets/:epic`, `POST /api/chart/select`, `POST /api/stream/pin`, `GET /api/markets/:epic/sentiment` | `GET /api/markets/:epic/candles` (PostgreSQL historical pagination) |
| Orders & Positions | `POST /api/orders/market`, `POST /api/orders/working`, `PUT /api/positions/:dealId`, `DELETE /api/positions/:dealId`, `PUT /api/workingorders/:dealId`, `DELETE /api/workingorders/:dealId` | `GET /api/orders/:id/audit` |
| History | `GET /api/history/activity`, `GET /api/history/transactions` | `GET /api/reports/performance` |
| Strategies | `POST /api/strategies`, `PATCH /api/strategies/:id`, `PATCH /api/strategies/:id/arm`, `DELETE /api/strategies/:id`, `POST /api/strategies/:id/backtest` | `POST /api/strategies/:id/walk-forward` |
| Intelligence & Lifecycle | `GET /api/intelligence/:epic`, `POST /api/intelligence/ai-advisory`, `PATCH /api/positions/:dealId/lifecycle`, `POST /api/lifecycle/evaluate` | `GET /api/ml/models` |
| Risk & Kill Switch | `PUT /api/risk/policy`, `POST /api/risk/kill-switch` | `PUT /api/settings/system` |
