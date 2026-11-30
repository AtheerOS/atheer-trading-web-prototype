# Production Readiness Checklist (Gate G)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REL-002` |
| **Version** | `1.0.0` |
| **Status** | `DEFERRED` (Post-Gate F Prerequisite) |
| **Date** | `2026-11-30` |

---

| Check ID | Category | Verification Item | Status |
| :--- | :--- | :--- | :--- |
| `PRD-01` | Gate F | Gate F DEMO round-trip execution & reconciliation passed | `BLOCKED` |
| `PRD-02` | Database | Cloud SQL PostgreSQL 16 (26 tables + triggers + partitions) operational | `SPECIFIED` |
| `PRD-03` | Endurance | 72-hour continuous DEMO soak test with >= 99.9% WS/session uptime | `DEFERRED` |
| `PRD-04` | Security | Secret Manager active; zero plaintext secrets; OWASP/penetration scan clean | `DEFERRED` |
| `PRD-05` | Operations | Cloud Monitoring alerts + automated backup + verified PITR DR drill | `DEFERRED` |
| `PRD-06` | Singleton | Single-leader lock verified for Strategy Orchestrator & Lifecycle | `DEFERRED` |
