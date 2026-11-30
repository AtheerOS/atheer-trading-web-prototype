# Operations Production Readiness Standards

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-OPS-005` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Operational Readiness Mandates (Pre-Gate G)

1. **Zero Single Point of Data Loss**: Cloud SQL HA enabled with automated daily snapshots and verified PITR test.
2. **Single Strategy Orchestrator Leader**: Never run two active Cloud Run instances executing the same armed strategy concurrently (enforce DB/Redis distributed lease or `max-instances=1` leader topology).
3. **Runbooks Verified**: Operator runbooks tested for: Kill Switch activation, Capital.com 401/10-min expiry storm, WS disconnect during news spike, and reconciliation mismatch resolution.
