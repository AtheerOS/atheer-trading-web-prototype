# Product Roadmap — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-PRD-002` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Product Lead & Chief Systems Architect |
| **Dependencies** | `PRD.md` |
| **Related Documents** | `Implementation-Roadmap.md`, `Demo-Trading-Acceptance.md` |

---

## Product Release Increments

| Release | Focus | Gate Required | Status |
| :--- | :--- | :--- | :--- |
| **R0 — Engineering Baseline** | Authoritative PRD, SRS, SAD, DB, API, Risk, Security, QA package | Gates A–D | `PROPOSED` (Package Delivered) |
| **R1 — Hybrid Demo Autonomous Platform** | Capital.com REST/WS adapter, 7 workstation workspaces, Central Risk Engine, OMS, 8 strategy templates, Market Intelligence, Backtester, Trade Lifecycle, Gemini Advisory, Firestore sync | Gate E | `IMPLEMENTED` / Mock `VERIFIED` |
| **R2 — Verified Live DEMO Operations** | Live Capital.com DEMO credential verification, multi-session soak tests, minimum-size round-trip trade confirmation & lifecycle close | **Gate F** | `BLOCKED` (Pending valid DEMO API key sign-in & live trade test) |
| **R3 — Production Persistence & Hardening** | PostgreSQL 16 ACID deployment, Drizzle/SQL migrations, Redis locks, external alerting, MFA & penetration testing, Python ML regime worker | **Gate G** | `SPECIFIED` / `DEFERRED` |
| **R4 — Owner-Authorized Live Execution** | Formal capital allocation sign-off, emergency runbooks, controlled micro-size LIVE activation | **Gate H** | `BLOCKED` (Requires Owner Sign-Off) |
