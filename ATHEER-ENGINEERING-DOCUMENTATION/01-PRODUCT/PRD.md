# Product Requirements Document (PRD) — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-PRD-001` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Systems Architect & Principal Product Engineer |
| **Dependencies** | `Project-Vision.md`, `Foundational-Platform-Specification.md` |
| **Related Documents** | `SRS.md`, `UI-UX-Specification.md`, `User-Journeys.md`, `Product-Roadmap.md` |

---

## 1. Product Vision & Mission

ATHEER Trading Pro is a private, owner-operated, fully Web-Based algorithmic and automated CFD trading platform designed to execute a disciplined, risk-governed, end-to-end trading lifecycle on regulated broker infrastructure (initially Capital.com).

---

## 2. Business Objectives

1. **Disciplined Capital Preservation:** Prevent catastrophic drawdowns through mandatory pre-trade risk authorization, automatic kill-switch disarmament, and adaptive stop protection.
2. **End-to-End Execution Integrity:** Eliminate silent order loss or duplicate execution using deterministic idempotency keys, mandatory broker deal confirmation, and automated portfolio reconciliation.
3. **Continuous Quantitative Intelligence:** Evaluate multi-timeframe indicators, market regimes, cross-asset correlations, and structural breaks continuously rather than relying on isolated signal alerts.
4. **Controlled Operational Evolution:** Prove complete execution reliability in **Capital.com DEMO** (`Gate F`) before any production hardening (`Gate G`) or explicit owner-authorized **LIVE** activation (`Gate H`).

---

## 3. Target Operating Model

- **Single-Owner Private Workstation (Multi-Role Ready):** Operated primarily by the Platform Owner (`OWNER / ADMIN` role), with optional read-only `AUDITOR` / `RISK_OBSERVER` separation in Phase 8.
- **Hybrid Autonomous Architecture:** Browser workstation serves as command/telemetry console; Express/Node.js backend executes all broker connectivity, strategy loops, risk locking, OMS state transitions, and lifecycle adjustments.

---

## 4. Product Scope & Functional Capabilities

| Domain | Required Capabilities | Codebase Status |
| :--- | :--- | :--- |
| **Broker Management** | Connect/disconnect Capital.com DEMO/LIVE via RSA password encryption; account switching (`PUT /api/v1/session`); ping latency & WS health monitoring. | `IMPLEMENTED` |
| **Market Monitoring** | Instrument search, category tree navigation, live bid/ask/spread quotes, 8 OHLC chart resolutions, 40-stream priority budget manager. | `IMPLEMENTED` |
| **Manual Trading** | Market, Limit, and Stop order ticket; pre-trade notional/exposure estimate; attach SL/TP/Guaranteed Stop/Trailing Stop; cancel/modify/close controls. | `IMPLEMENTED` |
| **Automated Trading** | Multi-strategy studio (`8 templates`: EMA Crossover, RSI Mean Reversion, ATR Breakout, MACD Momentum, Pullback Trend, Volatility Squeeze, Multi-Timeframe, AI-Assisted); explicit `enabled` vs `armed` two-stage gate; historical backtester; orchestrator conflict/correlation suppression. | `IMPLEMENTED` |
| **Market Intelligence** | Regime detection (`TRENDING`, `RANGING`, `HIGH_VOLATILITY`, `LOW_VOLATILITY`, `REVERSAL`, `ABNORMAL`), Z-score/spread anomaly flags, S/R clustering, Pearson cross-asset correlation matrix. | `IMPLEMENTED` |
| **AI-Assisted Decisions** | On-demand server-side Gemini structured advisory (`marketSummary`, `regimeValidation`, strategy/position guidance). Strictly non-executing. | `IMPLEMENTED` |
| **Portfolio & Position Lifecycle** | Open positions, working orders, broker activity/transactions, per-position thesis health score (`0–100`), adaptive ATR/structure trailing stop tightening, hypothesis-invalidation exit. | `IMPLEMENTED` |
| **Risk Management Center** | Global Kill Switch, daily loss limit, gross exposure cap, single-order cap, max open positions, feed staleness threshold, strategy cooldown, correlation exposure cap, auto-lifecycle toggle, risk audit table. | `IMPLEMENTED` |
| **Notifications & Alerting** | Real-time WebSocket event stream for quotes, orders, risk rejections, lifecycle modifications, health drops, reconciliation mismatches. Email/webhook escalation in Phase 7/8. | `IMPLEMENTED` (In-App WS) / `SPECIFIED` (External) |
| **Configuration & Persistence** | Cloud workspace hydration (`strategies`, `riskPolicy`, `orderLedger`, `riskAudits`, `lifecycleEvents`) via Google OAuth + Firestore rules; PostgreSQL ACID target schema. | `IMPLEMENTED` (Firestore) / `SPECIFIED` (PG) |
| **Reporting & Analytics** | Backtest metrics (Trades, Win%, PF, Net Return%, MaxDD%, Sharpe estimate), Signal & Lifecycle audit logs, reconciliation reports. Tax/PDF export deferred. | `IMPLEMENTED` (Core) / `DEFERRED` (Exports) |

---

## 5. Non-Functional Objectives

- **Security:** Zero exposure of Capital.com API keys, passwords, CST/X-SECURITY-TOKENs, or `GEMINI_API_KEY` to client code, browser storage, or Firestore documents.
- **Safety:** Fail-closed Risk Engine; LIVE order routing and LIVE strategy arming blocked at server level unless `CAP_ALLOW_LIVE_TRADING === 'true'`.
- **Reliability:** Zero unconfirmed/untracked broker mutations; automatic CST keepalive (`240s < 600s` expiry); automatic WS reconnection.
- **Observability:** Every risk decision, order transition, lifecycle mutation, and reconciliation run carries an immutable timestamped audit record.

---

## 6. User Roles and Permissions

| Role | Scope | Permissions |
| :--- | :--- | :--- |
| `OWNER` (`engineeringtxw@gmail.com`) | Full platform governance | Connect broker, submit orders, arm strategies, edit risk limits, trigger kill switch, authorize Gate H (`LIVE`). |
| `TRADER` (Future Multi-Seat) | Operational trading | Trade within owner-locked limits; cannot raise `maxDailyLoss`, `maxGrossExposure`, or enable LIVE mode. |
| `RISK_AUDITOR` (Future Read-Only) | Compliance & audit | View dashboards, risk audits, ledger, reconciliation; cannot submit orders or modify policies. |

---

## 7. Manual & Automated Trading Workflows

- **Manual Workflow:** Operator selects instrument -> inspects live quote, chart, and market intelligence -> configures Market/Limit/Stop ticket + SL/TP -> submits -> `POST /api/orders/*` -> Risk Engine lock -> Capital.com REST + Confirm -> Ledger + Reconciliation -> WS UI update.
- **Automated Workflow:** Continuous 5s engine loop updates regime & indicators -> evaluates `enabled` strategies -> checks `OrchestratorGate` (backtest fitness, regime compatibility, opposing conflict, correlation cap) -> if `armed` & `allowExecution`, creates order intent -> routes through identical Central Risk Engine & OMS pipeline.

---

## 8. Demo & Live Account Management

- Environment selector allows `demo` and `live` inspection.
- `Server Guard`: When `environment === 'live'` and `CAP_ALLOW_LIVE_TRADING !== 'true'`, `liveExecutionAllowed = false`; REST/WS telemetry works read-only while all position/working-order creation, modification, closing, lifecycle auto-mutation, and strategy arming throw/reject `403`.

---

## 9. MVP Scope Boundaries & Explicit Exclusions

### Complete Operational MVP (Delivered in Current Repository Build)
- Capital.com RSA authentication & 40-stream WS quote/OHLC multiplexer.
- Full Risk Engine -> Atomic Reservation -> OMS -> Deal Confirm -> Reconciliation loop.
- Multi-strategy runtime (8 templates), Market Intelligence, Backtester, Position Lifecycle Engine, Advisory AI, Risk Center, Firestore sync.

### Explicit Exclusions (`DEFERRED` / Out-of-Scope for MVP)
- Multi-broker routing beyond Capital.com (IBKR/OANDA adapters deferred).
- Autonomous LLM order placement without deterministic strategy + Risk Engine approval (permanently `REJECTED`).
- High-frequency sub-millisecond tick arbitrage / co-located FIX engines.
- Multi-tenant SaaS billing, retail social copy-trading, or guaranteed profit claims.

---

## 10. Product Acceptance Criteria

1. End-to-end Capital.com **DEMO** order lifecycle (open, confirm, modify SL/TP, close, reconcile) completes without discrepancies.
2. Stale quote, disconnected WS, Kill Switch active, oversized exposure, invalid SL/TP, and unapproved LIVE execution all reject cleanly at the Risk Engine with zero outbound `POST /positions`.
3. All automated unit, integration, TypeScript lint, Vite build, and Firestore security rules suites pass with zero failures.
