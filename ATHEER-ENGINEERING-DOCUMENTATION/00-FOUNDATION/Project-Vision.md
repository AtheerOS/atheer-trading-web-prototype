# Project Vision — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-FND-001` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Systems Architect & Product Lead |
| **Dependencies** | None (Root Charter) |
| **Related Documents** | `Foundational-Platform-Specification.md`, `PRD.md`, `Engineering-Governance.md` |

---

## 1. Product Identity

**ATHEER Trading Pro** is a private, owner-controlled, fully Web-Based algorithmic and automated Contract for Difference (CFD) trading platform engineered to integrate directly with regulated broker infrastructure (initially **Capital.com**).

ATHEER Trading Pro is **not** a passive charting dashboard, generic technical indicator viewer, alert-only signal feed, or unconstrained LLM trading chatbot. It is a deterministic, capital-preserving, multi-strategy autonomous trading system governed by an independent **Central Risk Engine**, a durable **Order Management System (OMS)**, an adaptive **Position Lifecycle Manager**, and an advisory-only **AI Intelligence Layer**.

---

## 2. Core Engineering & Trading Philosophy

1. **Capital Preservation First (`Risk First`):** Maximizing risk-adjusted expectancy takes absolute precedence over trade frequency. Every manual, strategy-driven, or lifecycle-triggered mutation must clear deterministic pre-trade controls.
2. **Continuous Market Intelligence:** Markets are analyzed continuously across timeframes, volatility clusters, correlation matrices, and liquidity spreads—not only at bar-close trigger instants.
3. **Adaptive Trade Lifecycle Management:** Open positions are actively governed (`ENTRY -> PROTECT -> TRAIL -> RE_EVALUATE -> EXIT`) through trailing protection and hypothesis-invalidation checks rather than static fire-and-forget brackets.
4. **Multi-Strategy Orchestration:** Competing strategies across FX, Commodities (Gold, Crude Oil), Indices, and 24/7 Crypto CFDs execute under a centralized orchestrator enforcing regime filtering, conflict suppression, and correlation caps.
5. **Controlled & Audited Autonomy:** Automation operates strictly inside owner-approved financial bounds. Live execution remains cryptographically/config-locked (`CAP_ALLOW_LIVE_TRADING !== 'true'`) until all verification gates (`Gate A–H`) are satisfied.
6. **Epistemic Honesty:** Strategy backtests and ML forecasts represent historical empirical estimates subject to spread, slippage, and regime shift—never guaranteed profitability.

---

## 3. Target Operating Model

```text
[Owner Browser Workstation (HTTPS/WSS)]
       │ Authenticated Session (No Broker Secrets in Browser)
       ▼
[ATHEER Core Engine Server (Node.js / TypeScript / Express)]
  ├── Market Data Manager (Capital.com WS + REST History, 40-stream cap)
  ├── Quantitative & Market Intelligence Engine (Indicators, Regime, Correlation)
  ├── Central Strategy Orchestrator (Regime Affinity, Conflict & Correlation Gates)
  ├── Advisory AI Layer (Gemini Structured Insights — Advisory Only)
  ├── Central Risk Engine (Fail-Closed Authorization Boundary + Atomic Exposure Lock)
  ├── Order Management System (Idempotency, State Machine, Confirm Deal, Reconcile)
  └── Adaptive Position Lifecycle Engine (ATR/Structure Trailing, Invalidation Exit)
       │ Encrypted Server-Side Capital.com Credentials (CST / X-SECURITY-TOKEN)
       ▼
[Capital.com Open API (DEMO / Owner-Gated LIVE)]
```

---

## 4. Platform Direction & Historical Scope Boundary

- The previous native macOS prototype initiative has been formally discontinued.
- **ATHEER Trading Pro** is engineered strictly as a **cross-platform Web-Based system** accessible over HTTPS, separating thin browser visualization (`React 19 + Lightweight Charts`) from authoritative server-side execution (`Express + TypeScript Engine`).
- Any prior macOS concepts may inform domain ideas only after independent validation against Capital.com's live Open API specification and web security standards.
