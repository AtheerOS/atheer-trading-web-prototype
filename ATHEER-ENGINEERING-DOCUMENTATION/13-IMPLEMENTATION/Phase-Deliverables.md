# Phase Deliverables Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-IMP-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

| Phase | Mandatory Concrete Deliverables |
| :--- | :--- |
| **Phase 0** | Complete `/ATHEER-ENGINEERING-DOCUMENTATION/` (`00`..`15`), OpenAPI 3.1 YAML, SQL DDL, 26 Mermaid Diagrams |
| **Phase 1–3** | `server.ts`, `server/*.ts`, `src/*.tsx`, `firestore.rules`, `tests/tradingCore.test.ts` (13/13), `firestore.rules.test.ts` |
| **Phase 4 (Gate F)** | Signed DEMO Execution Report containing real Capital.com `dealReference`, `dealId`, confirm payload, closure proof, reconciliation diff (`0`) |
| **Phase 5** | Provisioned Cloud SQL PG 16, Drizzle/SQL migration runner, automated partition job, PG trigger tests |
| **Phase 6** | Walk-forward validation suite, shadow ML model registry, PSI drift detector |
| **Phase 7** | 72-hour continuous DEMO soak log with zero unrecovered crashes or orphaned positions |
| **Phase 8 (Gate G)** | GCP Secret Manager bindings, security audit report, PITR restore evidence, Cloud Monitoring alerts |
| **Phase 9 (Gate H)** | Signed `Live-Trading-Authorization.md` certificate + isolated LIVE RiskPolicy + `CAP_ALLOW_LIVE_TRADING=true` |
