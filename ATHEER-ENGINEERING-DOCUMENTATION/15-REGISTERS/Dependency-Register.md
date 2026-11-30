# External & Internal Dependency Register

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REG-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` / Runtime Dependencies Installed |
| **Date** | `2026-11-30` |

---

| Dependency | Type | Purpose | Risk / Fallback |
| :--- | :--- | :--- | :--- |
| Capital.com Open API (REST & WSS) | External Broker | Market data, account state, CFD execution | Fail-closed Risk Engine + automatic reconnect + manual Kill Switch |
| Firebase Auth & Cloud Firestore | Managed BaaS | Owner Google Auth + workspace strategy/risk/audit persistence | Server session continues functioning; retry sync on network recovery |
| Gemini API (`@google/genai`) | External LLM | Non-executing `AIAdvisoryService` commentary | Graceful deterministic rule-based summary fallback (`server/aiAdvisory.ts`) |
| Node.js 20+ / Express 4 / React 19 / Vite 6 | Core Stack | Runtime, API server, UI workstation (`package.json`) | Lockfile-pinned dependencies |
| Cloud SQL PostgreSQL 16 (Phase 5) | Target DB | 26-table ACID relational ledger & partitioned market history | Spec complete; provisioned at Phase 5 |
