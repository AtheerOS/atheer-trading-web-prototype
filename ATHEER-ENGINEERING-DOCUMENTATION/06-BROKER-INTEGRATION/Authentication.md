# Broker Authentication & Demo/Live Environment Separation

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-BRK-003` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/capitalClient.ts` + `server/sessionManager.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Capital.com RSA-PKCS1 Session Flow

1. Client calls `POST /api/broker/connect` with `{ apiKey, identifier, password, environment }`.
2. Backend validates environment lock: if `environment === 'live'` and `process.env.CAP_ALLOW_LIVE_TRADING !== 'true'`, return HTTP `403 LIVE_TRADING_LOCKED` immediately before any outbound broker request.
3. Backend requests `GET /api/v1/session/encryptionKey` (`X-CAP-API-KEY`), encrypts `password|timeStamp` using RSA-PKCS1 public key, and calls `POST /api/v1/session`.
4. Backend captures `CST` and `X-SECURITY-TOKEN` response headers into server-side `SessionManager`, starts a <10-minute session keepalive timer, and returns an opaque `x-session-token` (`32-byte` random hex) to the browser.

## 2. Diagram 17 — Demo/Live Environment Separation Diagram

```mermaid
flowchart TB
    UI["Workstation Environment Selector\n(DEMO | LIVE Locked Badge)"] -->|"POST /api/broker/connect or /api/orders/*"| GUARD{"Server Env Guard\nCAP_ALLOW_LIVE_TRADING === 'true'?"}

    GUARD -->|"environment === 'demo'"| DEMO_PATH["DEMO Runtime Context"]
    GUARD -->|"environment === 'live' AND Flag != true"| BLOCK["HTTP 403 LIVE_TRADING_LOCKED\nAudit Alert Logged\nZero Outbound Broker Call"]
    GUARD -->|"environment === 'live' AND Gate H Signed"| LIVE_PATH["LIVE Runtime Context"]

    subgraph DEMO_ISOLATION["DEMO Isolation Zone"]
        DEMO_SM["DEMO SessionManager"]
        DEMO_REST["demo-api-capital.backend-capital.com"]
        DEMO_DB["environment_code = 'DEMO'"]
        DEMO_SM --> DEMO_REST
        DEMO_SM --> DEMO_DB
    end

    subgraph LIVE_ISOLATION["LIVE Isolation Zone (Separate Credentials & Limits)"]
        LIVE_SM["LIVE SessionManager"]
        LIVE_REST["api-capital.backend-capital.com"]
        LIVE_DB["environment_code = 'LIVE'"]
        LIVE_SM --> LIVE_REST
        LIVE_SM --> LIVE_DB
    end

    DEMO_PATH --> DEMO_ISOLATION
    LIVE_PATH --> LIVE_ISOLATION
```
