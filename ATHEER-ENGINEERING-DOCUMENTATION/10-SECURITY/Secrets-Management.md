# Secrets Management & Credential Rotation Policy

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-SEC-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Production KMS) / `IMPLEMENTED` (Server-Side Env & Session Isolation) |
| **Date** | `2026-11-30` |

---

## 1. Secret Inventory & Storage Policy

| Secret | Allowed Location (Current Dev) | Target Production Location (Gate G) | Browser Exposure |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server process `.env` / Cloud Run env | GCP Secret Manager (mounted server-side) | **PROHIBITED** |
| Capital.com `apiKey` & Password | Submitted via HTTPS `POST /api/broker/connect` -> ephemeral server memory only | GCP Secret Manager (`api_credential_refs` URI only) | **PROHIBITED** (`localStorage` never holds keys) |
| Capital.com `CST` / `X-SECURITY-TOKEN` | Server `SessionManager` memory | Encrypted server memory / Redis TLS | **PROHIBITED** |
| Firebase Web Config (`apiKey`, `projectId`) | Public client config (`firebase-applet-config.json`) | Public client config (protected by Auth + Firestore Rules) | Permitted (Public Firebase identifiers) |

## 2. Rotation & Revocation Rules

- Capital.com API keys must be rotated every 90 days or immediately upon suspected exposure (`POST /api/risk/kill-switch` + Capital.com portal revocation).
- Separate Capital.com API keys MUST be provisioned for `DEMO` vs `LIVE`; reuse across environments is strictly prohibited.
