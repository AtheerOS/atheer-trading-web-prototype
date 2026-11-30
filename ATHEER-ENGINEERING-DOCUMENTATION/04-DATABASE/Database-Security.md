# Database Security Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DB-004` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (PG) / Firestore Rules `VERIFIED` |
| **Date** | `2026-11-30` |

---

## 1. Encryption & Network Controls

1. **Encryption in Transit**: PostgreSQL connections require TLS 1.3 (`sslmode=verify-full`) over private VPC / Cloud SQL Auth Proxy; public TCP `5432` ingress disabled.
2. **Encryption at Rest**: AES-256 disk encryption managed by Cloud SQL CMEK (Customer-Managed Encryption Key).
3. **Zero Credential Persistence**: Broker passwords, API keys, `CST`, and `X-SECURITY-TOKEN` MUST NEVER be stored in PostgreSQL or Firestore. `api_credential_refs` stores KMS reference URIs only.

## 2. Role Separation (Least Privilege)

| DB Role | Permissions | Used By |
| :--- | :--- | :--- |
| `atheer_migrator` | DDL (`CREATE`, `ALTER`) in CI/CD migration job only | Migration pipeline |
| `atheer_runtime` | `SELECT`, `INSERT`, `UPDATE` on mutable operational tables; `SELECT`, `INSERT` ONLY on append-only tables (`risk_evaluations`, `executions`, `position_events`, `audit_logs`) | Express runtime |
| `atheer_readonly` | `SELECT` only (excluding `api_credential_refs`) | Analytics / audit export |

## 3. Verified Firestore Security Rules Summary (`/firestore.rules`)

- Default deny on all unmatched paths (`match /{document=**} { allow read, write: if false; }`).
- `users/{userId}` and subcollections require `request.auth != null && request.auth.uid == userId`.
- `audit/{eventId}` enforces strict immutability (`allow update, delete: if false`).
- Explicit schema validation on `strategies/{strategyId}` (`template` enum check, `size > 0`, `epic` string check) and `risk_policy`.
- Verified via `firestore.rules.test.ts` (1/1 PASSED) and `npx eslint firestore.rules` (0 errors).
