# Non-Functional, Security & Risk Requirements (`NFR-*`, `SEC-*`, `RSK-*`)

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-REQ-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Core `RSK/SEC` `IMPLEMENTED` / Rules & Unit `VERIFIED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Cybersecurity, Quantitative Risk & Reliability Architect |
| **Dependencies** | `SRS.md` |
| **Related Documents** | `Risk-Engine-Specification.md`, `Security-Architecture.md`, `Testing-Strategy.md` |

---

## 1. Centralized Risk Engine Requirements (`RSK-*`)

| ID | Priority | Control Rule & Mathematical/Logical Acceptance Criterion | Status |
| :--- | :--- | :--- | :--- |
| `RSK-001` | P0 | **LIVE Server Safety Lock:** Reject `environment === 'live'` order routing & strategy arming with `403` / `REJECTED` unless `CAP_ALLOW_LIVE_TRADING === 'true'`. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-002` | P0 | **Global Kill Switch:** When `killSwitchActive === true`, immediately disarm all strategies (`armed = false`) and reject all new `OPEN` orders (`0` broker calls). | `IMPLEMENTED` & `VERIFIED` |
| `RSK-003` | P0 | **Fail-Closed Connectivity Guard:** Reject orders whenever `!wsConnected` or `!lastRestOk` or `haltOnReconciliationMismatch && !reconciliation.inSync`. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-004` | P0 | **Feed Staleness Guard:** Reject orders when `now - quote.receivedAt > riskPolicy.maxFeedStalenessMs` (default `15,000 ms`) or bid/offer invalid (`<= 0`). | `IMPLEMENTED` & `VERIFIED` |
| `RSK-005` | P0 | **Instrument Market Status & Dealing Rules:** Reject orders if `marketStatus !== 'TRADEABLE'`, `size < minDealSize`, `size > maxDealSize`, or `SL/TP` attached on non-`stopLimitEligible` instrument. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-006` | P0 | **SL/TP Directional Geometry:** For `BUY`: require `stopLevel < refPrice < profitLevel`; for `SELL`: require `profitLevel < refPrice < stopLevel`. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-007` | P0 | **Single Order & Open Position Caps:** Reject when `size > maxSingleOrderSize` or (for market open) `positions.length >= maxOpenPositions`. | `IMPLEMENTED` |
| `RSK-008` | P0 | **Atomic Gross Exposure Reservation:** Serialize risk checks in `withRiskLock`; reject if `currentGrossExposure + reservedExposure + estimatedExposure > maxGrossExposure`. Concurrent competing orders must never double-spend headroom. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-009` | P0 | **Daily Loss Circuit Breaker:** Reject new entries when `account.balance.profitLoss < -Math.abs(maxDailyLoss)`. | `IMPLEMENTED` |
| `RSK-010` | P1 | **Strategy Cooldown & Cap:** Reject strategy orders if `now - lastOrderAt < minSecondsBetweenStrategyOrders * 1000` or `estimatedExposure > strat.maxCapitalExposure`. | `IMPLEMENTED` |
| `RSK-011` | P1 | **Cross-Asset Correlation Cap:** Orchestrator caps same-direction stacked exposure on correlated pairs (`Pearson r >= 0.80`) at `maxCorrelationExposure`. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-012` | P1 | **Immutable Risk Decision Audit:** Persist a `RiskDecisionAudit` record (`approved`, `reasons[]`, `estimatedExposure`, `timestamp`) for every evaluated order. | `IMPLEMENTED` & `VERIFIED` |
| `RSK-013` | P2 | **Margin Utilization & ATR Risk-Per-Trade Cap (Target PG Engine):** Enforce `projectedMarginUsed / equity <= maxMarginUtilizationPct` and `abs(entry - stop) * size <= equity * maxRiskPerTradePct`. | `SPECIFIED` (Phase 8 Target) |

---

## 2. Security Requirements (`SEC-*`)

| ID | Priority | Security Requirement & Verification Criterion | Status |
| :--- | :--- | :--- | :--- |
| `SEC-001` | P0 | Never transmit or persist Capital.com `apiKey`, `password`, `CST`, `X-SECURITY-TOKEN`, or `GEMINI_API_KEY` to browser bundle, `localStorage`, or Firestore. | `IMPLEMENTED` & `VERIFIED` (Static audit) |
| `SEC-002` | P0 | Enforce TLS/HTTPS in all preview/staging/production URLs and set `trust proxy` cleanly behind Google Cloud Run ingress. | `IMPLEMENTED` |
| `SEC-003` | P0 | Require opaque server `Bearer sessionToken` on all `/api/*` trading endpoints (except `/api/broker/ping-endpoint` and `/api/broker/connect`) and `/ws?token=`. | `IMPLEMENTED` |
| `SEC-004` | P0 | Validate all client inputs (`epic` regex `^[A-Za-z0-9._-]{1,40}$`, finite positive numbers, enum whitelists) with `400` fail-fast responses. | `IMPLEMENTED` |
| `SEC-005` | P0 | Enforce Firestore default-deny + verified-email owner checks (`request.auth.token.email_verified == true`), field allowlists (`hasOnly`), and terminal-state locks (`CONFIRMED`/`REJECTED` immutable). | `IMPLEMENTED` & `VERIFIED` (`eslint` + `firestore.rules.test.ts`) |
| `SEC-006` | P0 | Prevent XSS via React safe JSX bindings (zero `dangerouslySetInnerHTML`); prevent SQLi via parameterized Drizzle/PG queries in Phase 8. | `IMPLEMENTED` (React) / `SPECIFIED` (PG) |
| `SEC-007` | P1 | Enforce KMS/Secret Manager encryption at rest for stored broker credential references and MFA (`TOTP`/WebAuthn) before LIVE trading (`Gate G/H`). | `SPECIFIED` (Phase 8) |

---

## 3. Non-Functional Performance, Availability & Reliability (`NFR-*`)

| ID | Domain | Target Metric & Rationale | Status |
| :--- | :--- | :--- | :--- |
| `NFR-001` | Performance | Risk Engine pre-trade check `< 15 ms` p95 (`withRiskLock` CPU-only except initial uncached `getMarketDetails`). | `SPECIFIED` |
| `NFR-002` | Performance | WebSocket quote broadcast fan-out `< 50 ms` server-to-browser on local LAN/Cloud Run ingress. | `SPECIFIED` |
| `NFR-003` | Rate Compliance | Capital.com REST client enforces sliding windows: `<= 9 req/s` general (`10/s` broker cap) and `<= 8 req/s` with `>= 120 ms` gap on execution (`1 req/0.1s` broker cap). | `IMPLEMENTED` |
| `NFR-004` | Reliability | Auto-reconnect Capital.com WS with exponential/bounded backoff (`2.5s–3s`) and automatic re-subscription of `<= 40` budget epics. | `IMPLEMENTED` |
| `NFR-005` | Availability | Target `99.9%` uptime during market hours in Phase 8 multi-instance/HA PostgreSQL topology (single active trading engine leader lock to avoid duplicate execution). | `SPECIFIED` (Phase 8) |
| `NFR-006` | Recoverability | `RPO <= 1 minute` (PG WAL archiving + Firestore cloud sync) and `RTO <= 5 minutes` with automatic post-startup `runReconciliation()`. | `SPECIFIED` |
| `NFR-007` | Maintainability | Zero `tsc --noEmit` errors, zero Vite build errors, and `100%` passing automated unit/rules regression tests on every PR. | `IMPLEMENTED` & `VERIFIED` |
