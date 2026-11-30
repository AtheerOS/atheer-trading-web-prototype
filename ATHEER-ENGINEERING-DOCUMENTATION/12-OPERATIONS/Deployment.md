# CI/CD Deployment Pipeline Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-OPS-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Zero-Downtime Promotion Policy

No build may deploy to production/LIVE while any unit, integration, Firestore/PG migration, or lint gate fails. Database migrations run forward-only prior to container traffic shift, and `CAP_ALLOW_LIVE_TRADING` defaults strictly to `false` in all automated deployment templates.

## 2. Diagram 24 — CI/CD Pipeline

```mermaid
flowchart LR
    PR["Git Commit / PR"] --> S1["1. Static & Lint\ntsc --noEmit + eslint"]
    S1 --> S2["2. Automated Tests\nnpm test + firestore.rules.test.ts"]
    S2 --> S3["3. Build & Security Scan\nvite build + Dependency Audit"]
    S3 --> S4["4. Migration Dry-Run\nPostgreSQL 16 Ephemeral Container"]
    S4 --> S5["5. Deploy DEMO / Staging\n(CAP_ALLOW_LIVE_TRADING=false)"]
    S5 --> S6["6. Health Check & Smoke\nGET /api/broker/ping-endpoint"]
    S6 -->|"Manual Gate G/H Approval Only"| S7["7. Production Rollout\n(Canary + Rollback Ready)"]
```
