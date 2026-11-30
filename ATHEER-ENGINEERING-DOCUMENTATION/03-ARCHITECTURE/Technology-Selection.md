# Technology Selection & Evaluation Matrix — ATHEER Trading Pro

| Metadata | Value |
| :--- | :--- |
| **Document ID** | `ATH-ARC-005` |
| **Version** | `1.0.0` |
| **Status** | `PROPOSED` (Reference Core `IMPLEMENTED`) |
| **Date** | `2026-11-30` |
| **Owner** | Platform Owner |
| **Authoring Role** | Chief Software Architect |
| **Dependencies** | `SAD.md` |
| **Related Documents** | `ADR-001`..`ADR-005` |

---

## 1. Comprehensive Technology Decision Matrix

| Layer | Selected Technology | Alternatives Considered | Key Decision Rationale | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend Language & UI** | TypeScript + React 19 + Vite + Tailwind v4 | Next.js App Router, Angular, Vue | Single-page workstation needs continuous persistent WebSocket connections & instantaneous panel switching without SSR hydration overhead. | `IMPLEMENTED` |
| **Financial Charting** | TradingView Lightweight Charts v5 | Recharts, Chart.js, D3 custom canvas | Hardware-accelerated canvas candlestick/volume rendering with native zoom/pan and zero DOM lag on live ticks. | `IMPLEMENTED` |
| **Core Backend & Broker Gateway** | Node.js 22 + TypeScript + Express 4 + `ws` | Python FastAPI, Go Gin/Fiber | Unified TypeScript domain models (`src/types/trading.ts`) shared identically across frontend, backend, and tests; native async event loop ideal for I/O-bound REST + WS multiplexing. | `IMPLEMENTED` |
| **Quant Indicators & Backtester** | Pure TypeScript Modules (`server/indicators.ts`) | Separate Python microservice | Zero IPC serialization latency for `< 1,000`-bar OHLC calculations; straightforward unit verification (`node:test`). | `IMPLEMENTED` |
| **Target ML / Research Worker (Phase 6+)** | Python 3.12 + NumPy + Polars + scikit-learn | Pure JS TF.js | Recommended strictly when training gradient-boosted or deep sequence models offline (`Phase 6+`); avoided prematurely in Phase 1–5 to prevent polyglot ops overhead. | `PROPOSED` / `DEFERRED` |
| **Cloud Sync (Current Demo Phase)** | Firebase Auth + Cloud Firestore + Hardened Rules | Browser `localStorage` | Cross-device persistence with strict verified-email owner isolation without storing credentials. | `IMPLEMENTED` |
| **Primary Transactional DB (Target Prod)** | PostgreSQL 16 (with Drizzle ORM) | MongoDB, SQLite, MySQL | Exact `NUMERIC(20,8)` fixed-point decimal arithmetic, ACID transactions, foreign keys, `pg_partman`/time-range partitioning for historical candles. | `SPECIFIED` (Phase 8) |
| **Advisory AI** | Google Gemini API (`@google/genai`, `gemini-4-hydrogen`) | OpenAI, self-hosted LLM | Native structured JSON schema enforcement (`responseSchema`), fast analytical summarization, server-side key isolation. | `IMPLEMENTED` |

---

## 2. Deep Evaluation of Selected Reference Technologies

### 2.1 TypeScript + Node.js 22 + Express (Core Trading Backend)
1. **Technical Justification:** Eliminates schema drift between React workstation and trading engine via shared `src/types/trading.ts` interfaces; async single-threaded event loop makes mutex queuing (`withRiskLock`) deterministic without OS thread deadlocks.
2. **Alternatives:** Go (strong concurrency, extra language barrier with React UI), Python FastAPI (strong ML ecosystem, weaker static type sharing with frontend).
3. **Advantages:** Single toolchain (`tsx`, `tsc`, `vite`), rapid iteration, low memory footprint.
4. **Disadvantages:** CPU-heavy Monte Carlo or deep learning workloads must not block the event loop.
5. **Performance Considerations:** Pre-trade checks execute in `< 5 ms`; any heavy historical optimization `> 50 ms` moves to worker threads or Python batch workers in Phase 6+.
6. **Security Considerations:** Input sanitization, strict `express.json({ limit: '256kb' })`, `trust proxy`, zero credential persistence.
7. **Operational Implications:** Requires single active trading engine instance per broker account (`leader lock`) to avoid split-brain execution.
8. **Maintenance Implications:** Minimal dependency tree (`package.json` = 16 runtime packages).
9. **Integration Requirements:** Connects seamlessly with `ws`, `@google/genai`, and `pg` / `drizzle-orm` in Phase 8.

### 2.2 PostgreSQL 16 (Target Production Database)
1. **Technical Justification:** Financial ledgers, balance snapshots, order state machines, and audit trails demand ACID serializability and exact `NUMERIC(20,8)` decimal precision—floating-point binary rounding in NoSQL/JS numbers is unacceptable for long-term accounting reconciliation.
2. **Alternatives:** Cloud Firestore alone (implemented for Demo cloud sync; lacks multi-table SQL joins and transactional P&L aggregation), TimescaleDB extension (optional PG add-on for candles), Redis (supplementary ephemeral pub/sub or cache, not primary ledger).
3. **Advantages:** Foreign-key integrity, check constraints, PITR backups, row-level security.
4. **Disadvantages:** Requires managed instance provisioning (Cloud SQL) and schema migration discipline.
5. **Security & Operations:** Private VPC/Cloud SQL Auth Proxy connectivity, TLS in transit, KMS at rest, no plaintext broker API secrets in database rows.
