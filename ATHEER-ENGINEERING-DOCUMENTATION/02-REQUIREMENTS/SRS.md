# Software Requirements Specification (SRS) — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-REQ-001` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Systems Architect & Requirements Lead |
| **Dependencies** | `PRD.md`, `Foundational-Platform-Specification.md` |
| **Related Documents** | `Functional-Requirements.md`, `Non-Functional-Requirements.md`, `Requirements-Traceability-Matrix.md` |

---

## 1. SRS Scope & IEEE 830 / ISO 29148 Alignment

This SRS consolidates the behavioral, interface, execution, risk, security, performance, reliability, observability, and recovery specifications for **ATHEER Trading Pro**. Every requirement carries a unique identifier (`FR-*`, `TRD-*`, `RSK-*`, `SEC-*`, `NFR-*`), an objective measurable criterion, and explicit verification status distinguishing **provisional targets** from **currently verified measurements**.

---

## 2. System Interfaces Summary

1. **External Broker REST Interface:** `https://demo-api-capital.backend-capital.com` & `https://api-capital.backend-capital.com` (`/api/v1/*`).
2. **External Broker Streaming Interface:** `wss://api-streaming-capital.backend-capital.com/connect`.
3. **Client Browser HTTP/WS Interface:** HTTPS REST `/api/*` + authenticated WebSocket `/ws?token=...` on port `3000`.
4. **Cloud Workspace Persistence (Implemented Demo Phase):** Firebase Authentication + Cloud Firestore (`ai-studio-atheertradingpro-2dfc9c7e-257e-4c16-973e-84e68adc98d5`).
5. **Relational Transactional Store (Specified Target Phase):** PostgreSQL 16 (`NUMERIC(20,8)` financial precision, ACID audit ledger).
6. **Advisory AI Interface:** Server-side `@google/genai` (`gemini-4-hydrogen`) over `process.env.GEMINI_API_KEY`.

---

## 3. Requirement Categories Index

- **`FR-001..FR-025`** (`Functional-Requirements.md`): Broker session, market data, charting, strategy studio, backtester, orchestrator, AI advisory, workspace hydration, UI controls.
- **`TRD-001..TRD-014`** (`Functional-Requirements.md`): Order intents, OMS state transitions, idempotency, confirmation polling, lifecycle adjustments, reconciliation.
- **`RSK-001..RSK-014`** (`Non-Functional-Requirements.md`): Account, trade, portfolio, and operational fail-closed risk gates + Kill Switch + LIVE lock.
- **`SEC-001..SEC-012`** (`Non-Functional-Requirements.md`): Secret isolation, encryption, RBAC, CSRF/XSS/injection prevention, Firestore/SQL rule enforcement.
- **`NFR-001..NFR-015`** (`Non-Functional-Requirements.md`): Latency budgets, throughput, availability, reliability, observability, recovery targets.

---

## 4. Target vs. Verified Performance & Operational Targets

| Metric | Target Requirement | Current Verification Evidence | Status |
| :--- | :--- | :--- | :--- |
| Internal Risk + OMS Pre-Trade Evaluation Overhead | `< 15 ms` p95 (excluding external Capital.com RTT) | Mock test execution complete cycle ~`5–40 ms` CPU | `SPECIFIED` (Formal load benchmark `DEFERRED`) |
| Capital.com REST Ping Round-Trip | `< 500 ms` typical from `europe-west3` | Observed `91 ms` against Capital.com DEMO `/api/v1/time` | `VERIFIED` (Ping) |
| Feed Staleness Cutoff (`maxFeedStalenessMs`) | Configurable default `15,000 ms`; fail-closed `> limit` | Unit test #5 rejects `60s` stale quote with 0 broker calls | `IMPLEMENTED` & `VERIFIED` (Mock) |
| Capital.com Stream Budget | Hard cap `<= 40` concurrent instruments | Priority queue enforced in `recomputeStreamSubscriptions()` | `IMPLEMENTED` |
| Security Rules Static & Dirty-Dozen Suite | `0` ESLint errors; `100%` collection coverage | `npx eslint firestore.rules` (0 errors) & `firestore.rules.test.ts` (1/1 pass) | `VERIFIED` |
| Full Trading Core Automated Suite | `100%` pass on positive + failure/concurrency/LIVE guard tests | `tests/tradingCore.test.ts` (`13/13` passing) | `VERIFIED` (Mock) |
