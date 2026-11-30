# API Error Handling & Taxonomy

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-API-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (Core error middleware) / `SPECIFIED` (Standardized error catalog) |
| **Date** | `2026-11-30` |

---

## 1. Error Envelope Standard

Every non-2xx HTTP response returns JSON without stack traces or internal credential fragments:
```json
{
  "error": "Human-readable safe description",
  "code": "MACHINE_READABLE_ERROR_CODE",
  "requestId": "req_01J..."
}
```

## 2. Canonical Error Code Matrix

| HTTP Status | Error `code` | Layer | Retryable | Description |
| :--- | :--- | :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Express Validator | No | Malformed JSON, missing required field, invalid enum |
| `401` | `UNAUTHORIZED_SESSION` | Session Middleware | Re-auth | Missing or expired `x-session-token` |
| `403` | `LIVE_TRADING_LOCKED` | Environment Guard | No | `environment=live` blocked while `CAP_ALLOW_LIVE_TRADING !== 'true'` |
| `403` | `KILL_SWITCH_ACTIVE` | Risk Engine | No | Trading halted until manual owner reset |
| `409` | `IDEMPOTENCY_CONFLICT` | Execution Gateway | No | Duplicate `clientOrderId` / `idempotencyKey` already processed |
| `422` | `RISK_REJECTED` | Central Risk Engine | Fix params | Size, exposure, daily loss, spread, or stop rule failed |
| `429` | `BROKER_RATE_LIMIT` | Capital.com Adapter | Yes (backoff) | Capital.com HTTP 429 or internal token-bucket saturation |
| `502` | `BROKER_UPSTREAM_ERROR` | Capital.com Adapter | Conditional | Capital.com REST error normalized without raw secret headers |
| `503` | `QUOTE_STALE_FAIL_CLOSED` | Risk Engine | Yes | Missing/stale quote snapshot prevents safe pre-trade validation |
