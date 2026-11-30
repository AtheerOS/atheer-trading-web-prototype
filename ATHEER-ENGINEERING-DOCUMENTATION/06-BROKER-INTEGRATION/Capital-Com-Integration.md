# Capital.com Integration Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-BRK-001` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/capitalClient.ts` & `server/wsManager.ts`) + `SPECIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Verified Capital.com Open API Endpoints & Quotas

| Item | DEMO Environment | LIVE Environment (`BLOCKED`) |
| :--- | :--- | :--- |
| REST Base URL | `https://demo-api-capital.backend-capital.com` | `https://api-capital.backend-capital.com` |
| WebSocket URL | `wss://api-streaming-capital.backend-capital.com/connect` | `wss://api-streaming-capital.backend-capital.com/connect` |
| Authentication Prerequisites | 2FA enabled on Capital.com account; API key + Custom Password | Same + explicit Gate H owner authorization & `CAP_ALLOW_LIVE_TRADING=true` |
| Session Headers | `X-CAP-API-KEY`, `CST`, `X-SECURITY-TOKEN` (10-min idle expiry) | Same (strictly isolated server session) |
| Rate Limit (Global) | **10 requests / second** per user | **10 requests / second** per user |
| Rate Limit (`POST /session`) | **1 request / second** per API key | **1 request / second** per API key |
| Rate Limit (Order Entry) | **1 request / 0.1s** (`POST /positions`, `POST /workingorders`) & **1,000 req/hour** DEMO cap | **1 request / 0.1s** |
| WebSocket Subscriptions | Max **40 concurrent instruments**; keepalive `{ "destination": "ping" }` | Same |
| Account Switch Behavior | `PUT /api/v1/session` **disconnects active WebSocket** — backend automatically reconnects WS | Same |

## 2. Diagram 13 — Broker Integration Architecture

```mermaid
flowchart TB
    subgraph ATHEER["ATHEER Express Backend (Server-Side Only)"]
        EG["ExecutionGateway\n(Idempotency & Rate Pacer)"]
        SM["SessionManager\n(CST + X-SECURITY-TOKEN Refresh)"]
        SUB["SubscriptionManager\n(<= 40 Epics Priority Queue)"]
        CAPREST["CapitalComRestClient\n(server/capitalClient.ts)"]
        CAPWS["CapitalWebSocketManager\n(server/wsManager.ts)"]
    end

    subgraph CAPITAL["Capital.com Open API"]
        AUTH["POST /api/v1/session\nGET /api/v1/session/encryptionKey"]
        ACCT["GET /api/v1/accounts\nPUT /api/v1/session"]
        MKT["GET /api/v1/markets\nGET /api/v1/prices/:epic"]
        TRD["POST/PUT/DELETE /positions\nPOST/PUT/DELETE /workingorders"]
        CONF["GET /api/v1/confirms/:dealReference"]
        STRM["WSS Streaming Quotes & OHLC"]
    end

    SM --> CAPREST
    EG --> CAPREST
    SUB --> CAPWS
    CAPREST --> AUTH & ACCT & MKT & TRD & CONF
    CAPWS <--> STRM
```

## 3. Core REST Endpoint Mapping

- **Session & Auth**: `GET /api/v1/session/encryptionKey`, `POST /api/v1/session`, `GET /api/v1/session`, `PUT /api/v1/session`, `DELETE /api/v1/session`
- **Accounts & History**: `GET /api/v1/accounts`, `POST /api/v1/accounts/topUp` (DEMO max 100k/day), `GET /api/v1/history/activity`, `GET /api/v1/history/transactions`
- **Markets & Sentiment**: `GET /api/v1/marketnavigation`, `GET /api/v1/markets`, `GET /api/v1/markets/{epic}`, `GET /api/v1/prices/{epic}`, `GET /api/v1/clientsentiment/{marketId}`
- **Trading & Confirms**: `GET/POST /api/v1/positions`, `GET/PUT/DELETE /api/v1/positions/{dealId}`, `GET/POST /api/v1/workingorders`, `PUT/DELETE /api/v1/workingorders/{dealId}`, `GET /api/v1/confirms/{dealReference}`
