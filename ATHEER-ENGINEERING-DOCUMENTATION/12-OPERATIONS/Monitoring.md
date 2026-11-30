# Observability, Metrics & Alerting Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-OPS-003` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` / Core Audit Broadcast `IMPLEMENTED` |
| **Date** | `2026-11-30` |

---

## 1. Key Operational & Trading Telemetry

| Metric / Signal | Target Threshold | Alert Severity |
| :--- | :--- | :--- |
| `broker_rest_latency_p95_ms` | `< 500 ms` | `WARN` > 1,000 ms |
| `risk_evaluation_latency_p99_ms` | `< 10 ms` | `WARN` > 25 ms |
| `ws_upstream_reconnect_count_15m` | `<= 2` | `CRITICAL` if disconnected > 30s with open positions |
| `reconciliation_discrepancy_count` | `0` | `CRITICAL` immediately if > 0 unresolved |
| `daily_drawdown_pct` | `< maxDailyLossPct` | `CRITICAL` (auto-trips Kill Switch) |
| `api_429_rate_limit_hits` | `0` | `WARN` on any 429 burst |

## 2. Structured Log Redaction Rules

All server logs must emit JSON (`timestamp`, `level`, `component`, `environment`, `requestId`, `message`) and automatically scrub `X-CAP-API-KEY`, `CST`, `X-SECURITY-TOKEN`, `password`, and `GEMINI_API_KEY`.
