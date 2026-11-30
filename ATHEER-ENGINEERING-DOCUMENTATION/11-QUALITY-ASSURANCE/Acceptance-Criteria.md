# Engineering Acceptance Criteria

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-QA-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Gate-by-Gate Acceptance Criteria

| Gate | Objective Acceptance Criterion |
| :--- | :--- |
| **Gate A–D** | Complete documentation baseline (`00-FOUNDATION`..`15-REGISTERS`), all 26 diagrams, zero unresolved critical ambiguities, Owner sign-off |
| **Gate E** | Clean build (`tsc`, `vite build`), 100% passing unit/integration/rules test suites, HTTPS server running with LIVE locked |
| **Gate F (DEMO)** | Real Capital.com DEMO authentication via UI, WS tick stream receipt, minimum-size order executed -> `/confirms` `ACCEPTED` -> stop modified -> closed -> reconciled to 0 discrepancies |
| **Gate G (Prod)** | PostgreSQL 16 ACID ledger live, 72h DEMO soak test >= 99.9% uptime, security audit clean, DR backup/restore drill passed |
| **Gate H (LIVE)** | Gate G accepted + dedicated LIVE API key in Secret Manager + conservative LIVE RiskPolicy signed + explicit Owner written authorization & `CAP_ALLOW_LIVE_TRADING=true` |
