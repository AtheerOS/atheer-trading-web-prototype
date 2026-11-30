# Engineering & Trading Risk Register

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REG-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Living Register) |
| **Date** | `2026-11-30` |

---

| Risk ID | Risk Description | Likelihood | Impact | Mitigation & Control | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `RSK-PRJ-01` | Accidental LIVE capital order during DEMO testing or misconfigured env | Low | Critical | Server guard `CAP_ALLOW_LIVE_TRADING !== 'true'` returns `403 LIVE_TRADING_LOCKED` | `IMPLEMENTED` & `VERIFIED` |
| `RSK-PRJ-02` | Capital.com 10-minute CST session expiry drops automated lifecycle modifications | Medium | High | Automated session keepalive timer + 401 reconnect wrapper | `IMPLEMENTED` |
| `RSK-PRJ-03` | In-memory server session clears open strategy/tick history on container restart | Medium | High | Firestore workspace hydration active today; PostgreSQL 16 Phase 5 migration specified | `MITIGATED` (Phase 5 Pending) |
| `RSK-PRJ-04` | Strategy overfitting to historical noise or zero-friction backtests | High | High | Spread + slippage deduction implemented; walk-forward OOS & min-100 trade gate specified | `PARTIAL` |
| `RSK-PRJ-05` | WebSocket >40 epic subscription limit silently rejects critical quote feeds | Medium | High | Priority `SubscriptionManager` reserves slots for open positions & armed strategies | `IMPLEMENTED` |
| `RSK-PRJ-06` | Duplicate horizontal scaling executes armed strategy twice concurrently | Low (1 instance) | Critical | Single-leader Cloud Run (`max-instances=1`) / Phase 8 distributed advisory lock | `SPECIFIED` |
