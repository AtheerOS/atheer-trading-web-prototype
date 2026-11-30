# System Context — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-ARC-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Software Architect |
| **Dependencies** | `SAD.md` |
| **Related Documents** | `Capital-Com-Integration.md`, `Security-Architecture.md` |

---

## 1. Diagram 2 — System Context Diagram

```mermaid
flowchart TB
    Owner(["Platform Owner<br/>(Trader & Risk Approver)"])
    ATHEER["ATHEER Trading Pro System<br/>Web Workstation + Trading Engine"]
    CapitalREST["Capital.com Open API (REST)<br/>demo-api-capital.backend-capital.com<br/>api-capital.backend-capital.com"]
    CapitalWS["Capital.com Streaming API (WSS)<br/>wss://api-streaming-capital.backend-capital.com/connect"]
    Firebase["Firebase Auth & Cloud Firestore<br/>(Workspace Hydration & Audit Sync)"]
    Postgres["Target PostgreSQL 16<br/>(ACID Ledger & Time-Series Candles)"]
    Gemini["Google Gemini API<br/>(Server-Side Advisory Analysis)"]

    Owner -->|"HTTPS UI Commands & Live Telemetry"| ATHEER
    Owner -->|"Google OAuth2 / MFA"| Firebase
    ATHEER -->|"RSA Auth, Orders, Positions, Confirms"| CapitalREST
    CapitalWS -->|"Real-Time Market Quotes & OHLC"| ATHEER
    ATHEER <-->|"User-Scoped Encrypted Sync"| Firebase
    ATHEER <-->|"ACID SQL Ledger & Audit Persistence (Phase 8)"| Postgres
    ATHEER -->|"Structured Regime Prompt (Zero Secrets)"| Gemini
```

---

## 2. Trust Boundaries

| Boundary | Crossing Data | Security Policy |
| :--- | :--- | :--- |
| **B1: Browser <-> ATHEER Server** | Bearer `sessionToken`, order parameters, sanitized `WorkspaceSnapshot`. | HTTPS TLS 1.3; zero Capital.com secrets or `GEMINI_API_KEY` transmitted downward. |
| **B2: ATHEER Server <-> Capital.com** | `X-CAP-API-KEY`, `CST`, `X-SECURITY-TOKEN`, RSA encrypted password, deal payloads. | Host allowlist enforced (`CAPITAL_REST_BASES`), strict timeouts (`15s`), rate limiters. |
| **B3: Browser <-> Firestore** | Firebase ID token (`email_verified == true`), user-scoped strategies/policies/audits. | Enforced by compiled `firestore.rules` (default-deny, `hasOnly`, immutable terminal orders). |
| **B4: ATHEER Server <-> Gemini API** | Sanitized market regimes, indicator snapshots, position summaries. | Server-side `GEMINI_API_KEY` only; outputs schema-parsed advisory JSON, never raw orders. |
