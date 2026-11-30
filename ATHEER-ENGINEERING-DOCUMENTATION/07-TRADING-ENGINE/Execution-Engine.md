# Execution Engine & Failure Recovery Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/executionGateway.ts`) + `SPECIFIED` (PG Outbox) |
| **Date** | `2026-11-30` |

---

## 1. Execution Gateway Responsibilities

`ExecutionGateway` is the **sole software component permitted to invoke Capital.com order mutation endpoints** (`placeMarketOrder`, `placeWorkingOrder`, `modifyPosition`, `closePosition`, `modifyWorkingOrder`, `cancelWorkingOrder`). Every call requires a validated `RiskDecision` from `CentralRiskEngine` and an `idempotencyKey`.

## 2. Diagram 22 — Failure Recovery Diagram

```mermaid
flowchart TB
    REQ["Approved Order Request\n(idempotencyKey = K)"] --> DEDUP{"Idempotency Cache\nHas K?"}
    DEDUP -->|"Yes (Cached Result)"| RET["Return Existing Result\n(Prevent Double Execution)"]
    DEDUP -->|"No"| SUBMIT["POST /api/v1/positions"]

    SUBMIT -->|"Network Timeout / 5xx"| REC1["Query Broker Positions &\nRecent Activity by Reference"]
    SUBMIT -->|"401 Session Expired"| REAUTH["Refresh Session via\nPOST /api/v1/session"]
    REAUTH -->|"Success"| SUBMIT
    REAUTH -->|"Fail"| HALT["Trip Circuit Breaker +\nAlert Operator"]

    SUBMIT -->|"200 { dealReference }"| POLL["Poll GET /confirms/:ref\n(Bounded Retries)"]
    POLL -->|"Confirmed ACCEPTED"| SYNC["Reconcile & Broadcast\nSnapshot"]
    POLL -->|"Poll Timeout"| REC1

    REC1 -->|"Found on Broker"| SYNC
    REC1 -->|"Not Found on Broker"| FAIL["Mark RECONCILE_REQUIRED /\nSafe Retry Decision"]
```
