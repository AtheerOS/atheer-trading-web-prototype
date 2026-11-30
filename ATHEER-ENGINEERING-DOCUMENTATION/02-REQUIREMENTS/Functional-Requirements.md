# Functional & Trading Lifecycle Requirements (`FR-*`, `TRD-*`)

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-REQ-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Core `FR/TRD` `IMPLEMENTED` / Mock `VERIFIED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Principal Requirements Engineer |
| **Dependencies** | `SRS.md`, `PRD.md` |
| **Related Documents** | `Requirements-Traceability-Matrix.md`, `API-Specification.md`, `Test-Plan.md` |

---

## 1. Functional Platform Requirements (`FR-*`)

| ID | Priority | Requirement Description | Measurable Acceptance Criterion | Status |
| :--- | :--- | :--- | :--- | :--- |
| `FR-001` | P0 | Authenticate to Capital.com DEMO/LIVE using RSA-encrypted custom password (`GET /session/encryptionKey` -> `POST /session`). | Session returns valid `CST`/`X-SECURITY-TOKEN` in server RAM and issues opaque `sessionToken`; `401` fails fast with structured error. | `IMPLEMENTED` / Mock `VERIFIED` |
| `FR-002` | P0 | Enforce explicit Demo vs. Live account separation and display active environment continuously in `TopBar`. | Environment badge visibly shows `DEMO` or `LIVE`; switching accounts via `PUT /api/broker/account` re-syncs balances and WS subscriptions. | `IMPLEMENTED` |
| `FR-003` | P0 | Maintain session liveness via server keepalive (`<= 240s` interval < 10m Capital.com TTL). | `lastKeepaliveAt` and `restLatencyMs` update continuously; failures flip `restConnected = false` and halt automated execution. | `IMPLEMENTED` |
| `FR-004` | P0 | Discover multi-asset instruments via search (`GET /markets`) and category tree (`GET /marketnavigation`). | Operator can search/filter epics and view dealing rules (`minDealSize`, `maxDealSize`, `stopLimitEligible`, `marketStatus`). | `IMPLEMENTED` |
| `FR-005` | P0 | Stream live quotes & OHLC candles while enforcing Capital.com's 40-instrument subscription ceiling. | `subscribedEpics.length <= 40` prioritized as: Active Chart -> Enabled/Armed Strategies -> Open Positions/Orders -> Pinned Watchlist. | `IMPLEMENTED` |
| `FR-006` | P0 | Render multi-timeframe OHLC candlestick charts (`MINUTE` through `WEEK`) using authentic broker data only. | Switching resolution calls `POST /api/chart/select` and updates `Lightweight Charts`; zero synthetic bars shown as live prices. | `IMPLEMENTED` |
| `FR-007` | P1 | Compute modular quantitative indicator suite (`SMA`, `EMA`, `KAMA`, `RSI`, `MACD`, `ATR`, `ADX`, `Stochastic`, `CCI`, `Bollinger`, `Keltner`, `Supertrend`, `OBV`, `VWAP`, `Z-Score`, `BOS/CHoCH`). | Deterministic outputs validated against reference math; null/hold if candle history `< required period`. | `IMPLEMENTED` / `VERIFIED` |
| `FR-008` | P1 | Classify per-instrument market regime (`TRENDING`, `RANGING`, `HIGH_VOLATILITY`, `LOW_VOLATILITY`, `REVERSAL`, `ABNORMAL`) with confidence, anomalies, S/R levels, and multi-timeframe alignment. | Steady trend classifies `TRENDING`; Z-score `>= 2.8` or spread `> 0.85%` classifies `ABNORMAL` with anomaly alerts. | `IMPLEMENTED` / `VERIFIED` |
| `FR-009` | P1 | Compute cross-asset Pearson return correlation matrix across active instruments. | Returns coefficients `[-1, +1]` over last `<= 40` aligned closes; feeds Orchestrator correlation cap. | `IMPLEMENTED` |
| `FR-010` | P1 | Support CRUD, versioning (`v1, v2...`), live pause/enable, and explicit `armed` two-step safety toggle for 8 strategy templates. | Newly created strategies always start `armed = false`; editing bumps `version`; disabling automatically disarms. | `IMPLEMENTED` |
| `FR-011` | P1 | Provide deterministic historical strategy backtester computing `totalTrades`, `winRatePct`, `profitFactor`, `netReturnPct`, `maxDrawdownPct`, `sharpeEstimate`. | Same input candles and parameters produce identical summary metrics; updates `strategy.lastBacktest`. | `IMPLEMENTED` / `VERIFIED` |
| `FR-012` | P1 | Gate automated signals through Central Strategy Orchestrator before Risk Engine submission. | Blocks execution (`CONFLICT_SUPPRESSED`, `REGIME_FILTERED`, `CORRELATION_CAPPED`, `AUTO_SUSPENDED`) when constraints trip. | `IMPLEMENTED` / `VERIFIED` |
| `FR-013` | P2 | Provide on-demand server-side AI Advisory (`POST /api/intelligence/ai-advisory`) returning schema-validated JSON insights. | Uses `GEMINI_API_KEY` server-side only; fails cleanly with explicit error if key unset; zero direct broker access. | `IMPLEMENTED` |
| `FR-014` | P1 | Persist and hydrate user strategies, risk policy, order ledger, risk audits, and lifecycle events via authenticated Firestore workspace. | Verified Google user loads prior config on broker connect via `POST /api/workspace/hydrate` (always preserving Kill Switch & disarmed LIVE safety). | `IMPLEMENTED` |
| `FR-015` | P2 | Persist full transactional ledger, candles, and audit logs in ACID PostgreSQL 16 (Phase 8 Target). | Relational schema with `NUMERIC(20,8)` and foreign-key integrity prevents ephemeral RAM data loss across server restarts. | `SPECIFIED` |

---

## 2. Trading Engine, OMS & Position Lifecycle Requirements (`TRD-*`)

| ID | Priority | Requirement Description | Measurable Acceptance Criterion | Status |
| :--- | :--- | :--- | :--- | :--- |
| `TRD-001` | P0 | Route 100% of manual, strategy, and lifecycle order requests through one unified Risk + OMS gateway. | Zero direct broker `POST /positions` or `POST /workingorders` calls exist outside `executeThroughRiskAndOms()`. | `IMPLEMENTED` / `VERIFIED` |
| `TRD-002` | P0 | Enforce request idempotency via `idempotencyKey` checked atomically inside `withRiskLock`. | Concurrent or repeated requests with same `idempotencyKey` return existing `OrderLedgerRecord` and execute `<= 1` broker POST. | `IMPLEMENTED` / `VERIFIED` |
| `TRD-003` | P0 | Support Market (`POST /positions`), Limit & Stop (`POST /workingorders`) orders with optional SL, TP, Guaranteed Stop, and Trailing Stop. | Orders validated against Capital.com `dealingRules` (`minDealSize`, `maxDealSize`, `stopLimitEligible`). | `IMPLEMENTED` / Mock `VERIFIED` |
| `TRD-004` | P0 | Execute mandatory deal confirmation (`GET /api/v1/confirms/{dealReference}`) after every broker submission. | Transitions `PENDING_CONFIRMATION` -> `CONFIRMED` (`ACCEPTED` + `dealId`) or `BROKER_REJECTED` (`REJECTED`). | `IMPLEMENTED` / Mock `VERIFIED` |
| `TRD-005` | P0 | Handle submission timeouts and unresolved confirmations safely without blind duplicate retries. | Network timeout / 5xx / 404 transitions order to `UNRESOLVED`, keeps `reservedExposure`, and flags `reconciliation.inSync = false`. | `IMPLEMENTED` / `VERIFIED` |
| `TRD-006` | P0 | Reconcile internal ledger, open positions, and working orders against Capital.com periodically and after every order event. | `runReconciliation()` resolves pending `dealReference` confirmations, releases stale reservations, and reports count/dealId discrepancies. | `IMPLEMENTED` / `VERIFIED` |
| `TRD-007` | P0 | Support manual and autonomous position closing (`DELETE /positions/{dealId}`), modification (`PUT /positions/{dealId}`), and working order cancel/modify. | Every maintenance mutation records a `MODIFY`/`CLOSE`/`CANCEL` ledger entry, confirms deal, and runs reconciliation. | `IMPLEMENTED` / Mock `VERIFIED` |
| `TRD-008` | P1 | Continuously score open position thesis health (`0–100`) and lifecycle stage (`ENTRY -> PROTECT -> TRAIL -> RE_EVALUATE -> EXIT`). | Opposing structure CHoCH or `ABNORMAL` volatility degrades health score and transitions stage cleanly. | `IMPLEMENTED` / `VERIFIED` |
| `TRD-009` | P1 | Tighten stop-loss levels dynamically (`ATR_DYNAMIC` / `STRUCTURE`) when open trades move favorably (`>= 0.2%`), never widening stop risk. | Verified DEMO test confirms `PUT /positions/{dealId}` improves SL toward profit with `source = 'LIFECYCLE'`. | `IMPLEMENTED` / Mock `VERIFIED` |
| `TRD-010` | P1 | Auto-close invalidated open positions (`CLOSE_INVALIDATED`) when `thesisStatus === 'INVALIDATED'` and `ABNORMAL`/CHoCH detected. | Verified DEMO test confirms `DELETE /positions/{dealId}` records `LIFECYCLE` close audit event. | `IMPLEMENTED` / Mock `VERIFIED` |
| `TRD-011` | P2 | Compute portfolio-level realized P&L attribution by strategy ID and transaction history (`GET /history/transactions`). | Broker activity & transaction feeds mapped to strategy metrics in PostgreSQL ledger. | `SPECIFIED` (Raw feed `IMPLEMENTED`) |
