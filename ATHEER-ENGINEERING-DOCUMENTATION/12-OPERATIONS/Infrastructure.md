# Production & Staging Infrastructure Topology

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-OPS-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Production Topology) / Cloud Run Dev HTTPS + Firebase `ACTIVE` |
| **Date** | `2026-11-30` |

---

## 1. Environment Topology Summary

- **Current Verified Demo Runtime**: Google Cloud Run (`europe-west3`) serving Express 4 + React SPA on port `3000` + Firebase Auth & Firestore (`gen-lang-client-0292621048`), with `CAP_ALLOW_LIVE_TRADING` unset (`DEMO` only).
- **Target Production Topology (Gate G)**: Cloud Run (`min-instances >= 1` for WS continuity, single-leader strategy lock via Redis/PG advisory lock), Cloud SQL PostgreSQL 16 (Private IP + HA standby), GCP Secret Manager, and Cloud Monitoring.

## 2. Diagram 25 — Deployment Topology

```mermaid
flowchart TB
    OWNER["Platform Owner Browser\n(HTTPS / WSS TLS 1.3)"] --> LB["Cloud Run HTTPS Ingress\n(Rate Limit + TLS Termination)"]

    subgraph VPC["Private GCP Project Network (europe-west3)"]
        CR["Cloud Run Service\n(ATHEER Express + React Build\nmin-instances=1)"]
        SM["GCP Secret Manager\n(GEMINI_API_KEY, Broker Refs)"]
        PG[("Cloud SQL PostgreSQL 16\n(26 Tables + HA Standby)")]
        FB[("Firebase Auth + Firestore\n(Workspace Sync + Rules)")]
        MON["Cloud Logging & Alerting\n(Structured JSON + Metrics)"]

        CR -->|"IAM Secret Access"| SM
        CR -->|"Private TLS"| PG
        CR -->|"Structured Logs"| MON
    end

    OWNER <-->|"Firebase Auth / Firestore"| FB
    CR <-->|"DEMO / LIVE (Gated) REST & WSS"| CAP["Capital.com Open API"]
    CR -->|"Server-Side Only"| GEM["Gemini API"]
```
