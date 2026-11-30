# Live Trading Authorization Framework (Gate H)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REL-003` |
| **Version** | `1.0.0` |
| **Status** | `BLOCKED` (Server LIVE Lock Enforced) |
| **Date** | `2026-11-30` |

---

## 1. Mandatory Unblock Conditions for Gate H

LIVE capital execution on Capital.com (`https://api-capital.backend-capital.com`) MUST remain unconditionally blocked (`CAP_ALLOW_LIVE_TRADING` unset/`false`) until **ALL** conditions below are verified and countersigned by the Platform Owner:

1. **Gate F (`DEMO` Proof) & Gate G (`Production Readiness`)**: Both formally marked `ACCEPTED`.
2. **Dedicated LIVE Credentials**: Separate Capital.com LIVE API key provisioned in GCP Secret Manager (zero key sharing with DEMO).
3. **Conservative Initial LIVE Risk Policy**:
   - `maxRiskPerTradePct <= 0.5%`
   - `maxDailyLossPct <= 2.0%`
   - `maxConcurrentPositions <= 2`
   - Micro initial capital allocation ceiling explicitly documented.
4. **Verified Emergency Kill Switch Drill**: Confirmed end-to-end Kill Switch flatten drill under production config.
5. **Explicit Owner Authorization Record**:

```text
ATHEER TRADING PRO — GATE H LIVE AUTHORIZATION CERTIFICATE
Owner Email: engineeringtxw@gmail.com
Gate F Evidence Ref: [PENDING]
Gate G Evidence Ref: [PENDING]
Approved LIVE Account ID: [PENDING]
Max Initial Capital & Daily Loss Cap: [PENDING]
Owner Signature & UTC Timestamp: [NOT AUTHORIZED — LIVE LOCKED]
```
