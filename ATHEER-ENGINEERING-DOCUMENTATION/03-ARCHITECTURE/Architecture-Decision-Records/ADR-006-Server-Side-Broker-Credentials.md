# ADR-006: Zero Browser-Exposed Broker Credentials & Server-Side Session Management

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-006` |
| **Status** | `APPROVED` (`IMPLEMENTED` in `server/sessionManager.ts` & `server.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Context

Exposing Capital.com API keys, account passwords, `CST`, `X-SECURITY-TOKEN`, or `GEMINI_API_KEY` in browser `localStorage`, client bundles, or Firestore documents creates critical credential exfiltration risks.

## 2. Decision

1. Browser submits broker credentials once over HTTPS `POST /api/broker/connect` and immediately clears password/API key fields from client memory.
2. Express backend stores encrypted/in-memory session tokens (`CST`, `X-SECURITY-TOKEN`) in `SessionManager` keyed by a server-issued opaque `x-session-token` (`crypto.randomBytes`), never returning broker headers to the browser.
3. All WebSocket subscriptions terminate at `/ws?token=...` on the Express server, which proxies sanitized quotes/events from the upstream Capital.com WebSocket.
4. Target production deployments store long-lived secrets solely in KMS / GCP Secret Manager (`api_credential_refs` stores secret resource IDs only, zero plaintext).

## 3. Consequences

- **Positive**: Eliminates XSS-based broker key harvesting and prevents direct browser-to-broker CORS/token leakage.
- **Negative**: In-memory session store requires re-login after backend container restarts until encrypted Redis/KMS session backing is enabled in Phase 8.
