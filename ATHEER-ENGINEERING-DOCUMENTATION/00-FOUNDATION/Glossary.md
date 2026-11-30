# Domain & Engineering Glossary — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-FND-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Systems Architect |
| **Dependencies** | `Project-Vision.md` |
| **Related Documents** | `Data-Dictionary.md`, `Capital-Com-Integration.md` |

---

| Term | Authoritative Definition |
| :--- | :--- |
| **ATHEER Core Engine** | Server-side Node.js/TypeScript runtime hosting session management, market data cache, indicators, strategy orchestrator, Central Risk Engine, OMS, and trade lifecycle manager. |
| **Broker Adapter** | Abstraction boundary (`CapitalRestClient` / `CapitalStreamClient` in `server/capitalClient.ts`) isolating Capital.com HTTP/WS specifics from core trading logic. |
| **Central Risk Engine** | Mandatory, fail-closed pre-trade validation gate evaluating account, trade, portfolio, and operational controls under a serialized mutex lock (`withRiskLock`). |
| **CST / X-SECURITY-TOKEN** | Capital.com session authentication headers returned by `POST /api/v1/session`, valid for 10 minutes of inactivity, kept strictly in server memory. |
| **Deal Reference vs. Deal ID** | `dealReference` is returned asynchronously by Capital.com on order submission; `dealId` is the permanent position/order identifier returned upon `GET /api/v1/confirms/{dealReference}`. |
| **Disarmed vs. Enabled Strategy** | `enabled = true` evaluates live indicators & generates alerts; `armed = true` additionally authorizes signal routing to the Central Risk Engine (still blocked if Kill Switch is active or LIVE is locked). |
| **Epic** | Capital.com unique instrument identifier (e.g., `BTCUSD`, `GOLD`, `OIL_CRUDE`, `EURUSD`, `US100`). |
| **Fail-Closed** | Safety design rule whereby missing market data, broker disconnection, reconciliation error, or risk service failure results in automatic order `REJECTED`. |
| **Idempotency Key** | Client/server unique UUID preventing duplicate order dispatch across retries or concurrent submissions. |
| **Kill Switch** | Global emergency halt (`riskPolicy.killSwitchActive = true`) that immediately disarms all strategies and blocks all new trade entries. |
| **Lifecycle Stage** | Position management progression: `ENTRY` -> `PROTECT` -> `TRAIL` -> `RE_EVALUATE` -> `EXIT`. |
| **Market Regime** | Quantitative state classification: `TRENDING`, `RANGING`, `HIGH_VOLATILITY`, `LOW_VOLATILITY`, `REVERSAL`, or `ABNORMAL`. |
| **OMS (Order Management System)** | Authoritative internal order ledger managing state transitions, reservations, broker confirmations, and maintenance actions (`OPEN`, `CLOSE`, `MODIFY`, `CANCEL`). |
| **Reconciliation** | Periodic and post-trade comparison between ATHEER internal state (`orderLedger`, `positions`, `workingOrders`) and Capital.com authoritative REST endpoints. |
| **Reserved Exposure** | Notional exposure temporarily locked by an `APPROVED`, `SUBMITTED`, `PENDING_CONFIRMATION`, or `UNRESOLVED` order until confirmed or reconciled. |
| **Stream Budget** | Enforced 40-instrument concurrent WebSocket subscription limit imposed by Capital.com Streaming API. |
| **UNRESOLVED State** | Order outcome when network timeout or 404/5xx confirmation prevents knowing whether Capital.com executed the trade; prohibits blind retries until reconciled. |
