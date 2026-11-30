# Engineering Backlog & Next Milestones

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-IMP-003` |
| **Version** | `1.0.0` |
| **Status** | `APPROVED` (Active Backlog) |
| **Date** | `2026-11-30` |

---

## Priority Ordered Engineering Backlog

| ID | Epic / Phase | Task Description | Priority | Status |
| :--- | :--- | :--- | :--- | :--- |
| `BL-001` | Gate F (Phase 4) | Owner supplies valid Capital.com DEMO API key + credentials in Broker UI; execute minimum-size round-trip trade & document evidence | `P0` | `BLOCKED` (Input Needed) |
| `BL-002` | Phase 5 (DB) | Provision Cloud SQL PostgreSQL 16 and apply `0001_init_atheer_core.sql` | `P1` | `SPECIFIED` |
| `BL-003` | Phase 5 (DB) | Implement PG repository persistence in `SessionManager` & `ExecutionGateway` | `P1` | `SPECIFIED` |
| `BL-004` | Phase 6 (Quant) | Add Out-of-Sample & Walk-Forward runner to `server/backtester.ts` | `P2` | `SPECIFIED` |
| `BL-005` | Phase 8 (Sec) | Add Helmet CSP, distributed Redis rate limiting, and Secret Manager KMS resolver | `P2` | `SPECIFIED` |
| `BL-006` | Phase 8 (Ops) | Configure Cloud Monitoring SLO alerts and perform PostgreSQL PITR DR drill | `P2` | `SPECIFIED` |
| `BL-007` | Phase 9 (Gate H) | Review Gate G report and execute Owner LIVE authorization protocol | `P3` | `BLOCKED` |
