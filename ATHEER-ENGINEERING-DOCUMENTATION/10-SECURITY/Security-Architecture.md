# Security Architecture Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-SEC-001` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` / Core Controls `IMPLEMENTED` (`server.ts`, `firestore.rules`) |
| **Date** | `2026-11-30` |

---

## 1. Defense-in-Depth Control Layers

1. **Transport Security**: HTTPS / WSS exclusively via Cloud Run TLS 1.3 ingress; HTTP downgraded connections rejected at edge.
2. **Zero Browser Credential Exposure (`ATH-ADR-006`)**: Capital.com API key, password, `CST`, `X-SECURITY-TOKEN`, and `GEMINI_API_KEY` exist solely inside Express server memory / server environment.
3. **Server-Side Environment Lock (`SEC-002`)**: `LIVE` environment requests rejected with `403 LIVE_TRADING_LOCKED` unless `CAP_ALLOW_LIVE_TRADING === 'true'`.
4. **Centralized Fail-Closed Risk Gatekeeper**: Every order/modify/close path passes through `CentralRiskEngine` before `ExecutionGateway`.
5. **Firebase/Firestore Workspace Isolation**: Verified `firestore.rules` restrict workspace documents to authenticated `request.auth.uid == userId` and enforce append-only `audit` logs.
6. **Target Phase 8 Hardening (`SPECIFIED`)**: Helmet CSP headers, Redis-backed distributed rate limiting, OIDC MFA enforcement, KMS CMEK, and immutable PostgreSQL audit hash-chaining.
