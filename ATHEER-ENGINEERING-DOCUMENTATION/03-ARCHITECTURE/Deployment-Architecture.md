# Deployment Architecture — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-ARC-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Cloud Run Dev/Preview) / `SPECIFIED` (Production Multi-Tier) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Infrastructure & Cloud Architect |
| **Dependencies** | `SAD.md` |
| **Related Documents** | `Infrastructure.md`, `Deployment.md` |

---

## 1. Diagram 5 — Physical Deployment Architecture

```mermaid
flowchart TB
    subgraph ClientEdge["Client Tier"]
        Browser["Owner HTTPS Browser"]
    end

    subgraph CloudRun["Google Cloud Run (europe-west3 HTTPS Ingress)"]
        Ingress["Managed TLS 1.3 Reverse Proxy (Port 443 -> 3000)"]
        Container["ATHEER Node.js 22 Container<br/>Express 4 + Built Vite SPA (dist/) + WS Engine"]
        Secrets["Cloud Run Env / Secret Manager<br/>(GEMINI_API_KEY, CAP_ALLOW_LIVE_TRADING=false)"]
    end

    subgraph DataPlane["Persistence Tier"]
        Firestore["Firebase Auth + Cloud Firestore<br/>(ai-studio-atheertradingpro)"]
        PG["Target Managed PostgreSQL 16 (Cloud SQL)<br/>(Phase 8 ACID Store)"]
    end

    subgraph BrokerPlane["Capital.com Broker Infrastructure"]
        DemoEP["Capital.com DEMO Gateway"]
        LiveEP["Capital.com LIVE Gateway (Order Locked)"]
    end

    Browser <-->|"HTTPS / WSS"| Ingress
    Ingress <--> Container
    Secrets -.-> Container
    Browser <-->|"User-Scoped Auth/Sync"| Firestore
    Container <-->|"Phase 8 Private VPC Connector"| PG
    Container <-->|"TLS REST / WSS"| DemoEP
    Container -.->|"Read-Only Telemetry Only"| LiveEP
```

---

## 2. Current Verified Runtime Endpoints

| Environment | URL | Execution Guard |
| :--- | :--- | :--- |
| **Dev Runtime** | `https://ais-dev-nlw2mgfxn2or2x54laa576-685989392151.europe-west3.run.app` | DEMO enabled; LIVE locked (`CAP_ALLOW_LIVE_TRADING` unset) |
| **Shared Preview** | `https://ais-pre-nlw2mgfxn2or2x54laa576-685989392151.europe-west3.run.app` | DEMO enabled; LIVE locked (`CAP_ALLOW_LIVE_TRADING` unset) |
| **Production Target** | Dedicated single-leader Cloud Run service + Private Cloud SQL PG + Secret Manager | Requires Gate G + Gate H authorization |
