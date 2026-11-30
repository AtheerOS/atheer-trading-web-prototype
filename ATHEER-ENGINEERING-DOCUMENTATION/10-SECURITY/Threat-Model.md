# STRIDE Threat Model & Mitigations

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-SEC-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` / Mitigations Partially `IMPLEMENTED` |
| **Date** | `2026-11-30` |

---

## 1. Protected Assets & Trust Boundaries

- **Assets**: Owner capital (DEMO virtual balance today; LIVE equity post-Gate H), Capital.com API keys & `CST`/`X-SECURITY-TOKEN`, `GEMINI_API_KEY`, strategy intellectual property, immutable audit trail.
- **Trust Boundaries**: (B1) Browser <-> Express HTTPS/WSS; (B2) Express <-> Capital.com Open API; (B3) Express <-> Firebase/PostgreSQL; (B4) Strategy/AI <-> Risk/OMS.

## 2. STRIDE Threat Matrix

| ID | Category | Threat Scenario | Mitigation Control | Status |
| :--- | :--- | :--- | :--- | :--- |
| `THR-01` | Spoofing / Tampering | Client alters `environment: "live"` or injects forged order size | Server-side `CAP_ALLOW_LIVE_TRADING` lock + `CentralRiskEngine` re-computes sizing/rules server-side | `IMPLEMENTED` |
| `THR-02` | Info Disclosure | XSS extracts Capital.com API key or `CST` from browser storage | Keys never stored in browser/Firestore; `SessionManager` holds `CST` server-side only | `IMPLEMENTED` |
| `THR-03` | Repudiation | Operator or bug modifies/deletes past trade audit logs | Firestore `audit` rules block `update/delete` (`VERIFIED`); target PG triggers block mutations | `VERIFIED` (Firestore) |
| `THR-04` | Denial of Service | Runaway strategy floods Capital.com `POST /positions` (>10 req/s) | Orchestrator cooldown + `ExecutionGateway` idempotency + rate pacer + Kill Switch | `IMPLEMENTED` |
| `THR-05` | Elevation of Privilege | Unauthenticated request hits `/api/orders/*` or reads another user's Firestore data | `requireBrokerSession` middleware + `firestore.rules` `uid` match | `IMPLEMENTED` & `VERIFIED` |
| `THR-06` | Tampering (AI) | Prompt injection / LLM hallucination triggers unauthorized order | `AIAdvisoryService` has zero execution imports and `advisoryOnly: true` contract | `IMPLEMENTED` |
| `THR-07` | Info Disclosure | Secret leakage in container logs or exception responses | Error normalizer strips auth headers; log redaction filter (`SPECIFIED` audit in Phase 8) | `IMPLEMENTED` / Phase 8 Audit |
