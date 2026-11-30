# User Journeys — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-PRD-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Flows J1–J6 `IMPLEMENTED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | UX & Trading Systems Architect |
| **Dependencies** | `PRD.md` |
| **Related Documents** | `UI-UX-Specification.md`, `Demo-Trading-Acceptance.md` |

---

## J1 — Broker Connection & Workspace Hydration
1. Owner opens ATHEER over HTTPS (`/connect` view active while other workspaces stay gated).
2. Owner tests gateway reachability (`Ping Gateway` -> `GET /api/broker/ping-endpoint?environment=demo`), selects `DEMO` (or read-only `LIVE`), enters Capital.com API key, identifier, and custom password.
3. Server encrypts password via RSA public key, opens Capital.com session, stores CST/tokens in server RAM only, returns opaque `sessionToken`.
4. Optionally signs in with Google (Firebase Auth) to hydrate saved strategies, risk policy, order ledger, and lifecycle events via `POST /api/workspace/hydrate`.
5. Terminal workspace unlocks and loads active instrument OHLC chart + live WS stream.

## J2 — Market Monitoring & Quantitative Intelligence Inspection
1. Owner opens **Market Intelligence** (`intelligence` tab) or **Market Explorer** (`markets` tab).
2. Reviews live regime (`TRENDING` / `RANGING` / `ABNORMAL` etc.), ADX trend strength, ATR%, Z-score anomalies, support/resistance clusters, multi-timeframe alignment, and Pearson cross-asset correlations.
3. Triggers on-demand **Run AI Advisory** (`POST /api/intelligence/ai-advisory`) for structured Gemini evaluation without granting execution privileges.

## J3 — Manual Order Ticket Execution
1. Owner selects a tradeable instrument (e.g., `BTCUSD` or `GOLD`) in **Trading Terminal**.
2. Enters direction (`BUY`/`SELL`), size, optional SL/TP levels, and sees estimated notional exposure.
3. Clicks submit -> Central Risk Engine verifies feed freshness, exposure caps, SL geometry -> OMS dispatches -> polls `/confirms/{dealReference}` -> updates Positions & Reconciliation.

## J4 — Strategy Configuration, Backtest & Armed Autonomous Execution
1. Owner opens **Strategy Studio**, creates or selects one of the 8 strategy templates (e.g., `EMA_CROSSOVER` on `GOLD` or `OIL_CRUDE`).
2. Runs **Backtest** (`POST /api/strategies/:id/backtest`) to verify Win%, Profit Factor, Net Return%, MaxDD%, and Sharpe estimate.
3. Explicitly toggles **Armed · Auto-Routing**. Orchestrator validates regime affinity, absence of opposing conflicts, and correlation cap before routing signals to Central Risk Engine.

## J5 — Adaptive Position Lifecycle & Protective Trailing
1. In **Orders & Positions**, owner views real-time P&L alongside each position's **Lifecycle Health (`0–100`)**, **Stage (`PROTECT`/`TRAIL`/`RE_EVALUATE`/`EXIT`)**, and **Thesis Status**.
2. Owner may toggle per-position `AUTO`/`MANUAL` or click **Evaluate Lifecycle** (`POST /api/lifecycle/evaluate`) to trigger ATR-dynamic trailing stop tightening (`PUT /api/v1/positions/:dealId`) or invalidation exit (`DELETE /api/v1/positions/:dealId`).

## J6 — Emergency Kill Switch & Reconciliation
1. Owner clicks red **Kill Switch** control in persistent `TopBar` (`POST /api/risk/kill-switch`).
2. Server immediately sets `killSwitchActive = true`, disarms all strategies, and rejects all subsequent opening orders while leaving manual close controls available to flatten exposure.
3. In **Risk & Reconciliation**, owner runs **Reconcile Now** (`POST /api/reconcile`) to verify internal ledger matches Capital.com broker state (`inSync: true`).
