# Security & Trading Incident Response Plan

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-SEC-005` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Severity Classification & Immediate Actions

| Severity | Examples | Target Response | Mandatory First Action |
| :--- | :--- | :--- | :--- |
| **SEV-1 (Capital / Key Risk)** | Unexplained open position, credential compromise, accidental LIVE exposure | Immediate (< 2 min) | Engage Kill Switch (`POST /api/risk/kill-switch`), revoke Capital.com API key in broker portal, close unauthorized positions |
| **SEV-2 (Execution / Sync)** | Reconciliation mismatch, stuck `PENDING_CONFIRMATION`, WS drop during high volatility | < 15 min | Disarm automated strategies, run `POST /api/reconcile`, inspect Capital.com Activity log |
| **SEV-3 (Advisory / UI)** | Gemini API timeout, chart lag, Firestore sync warning | Next maintenance window | Verify deterministic fallback active; inspect server logs |

## 2. Post-Incident Protocol

1. Preserve immutable `audit_logs` and Capital.com `/history/activity` export.
2. Conduct root-cause blameless post-mortem logged in `15-REGISTERS/Change-Log.md`.
3. Automated strategies remain disarmed until explicit owner sign-off and passing regression test verification.
