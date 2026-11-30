# Broker Order Lifecycle & Confirmation Polling

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-BRK-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/executionGateway.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Asynchronous Deal Reference Confirmation Protocol

Capital.com order submissions (`POST /api/v1/positions`, `POST /api/v1/workingorders`, `PUT/DELETE /positions/:dealId`) return a `{ dealReference }` synchronously, while final broker acceptance, `dealStatus` (`ACCEPTED` | `REJECTED`), `affectedDeals`, and `dealId` are resolved via `GET /api/v1/confirms/{dealReference}`.
`ExecutionGateway` enforces:
- Pre-trade idempotency deduplication by `idempotencyKey`.
- Minimum 0.1s inter-order pacing per Capital.com limits.
- Confirmation polling with bounded retries/backoff, followed immediately by broker position/working-order reconciliation.

## 2. Diagram 14 — Order Execution Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Trader as Workstation / Strategy
    participant API as Express /api/orders/market
    participant RE as CentralRiskEngine
    participant EG as ExecutionGateway
    participant CAP as Capital.com REST API
    participant REC as Reconciliation Engine
    participant WS as Client WS Broadcast

    Trader->>API: Submit Order (epic, dir, size, SL, TP, idempotencyKey)
    API->>RE: evaluateOrder(request, account, marketRules, quote)
    alt Fails Any Risk Rule or LIVE Locked
        RE-->>API: REJECT (reason codes)
        API-->>Trader: HTTP 422 / 403 + Audit Event
    else Approved or Clamped
        RE-->>API: APPROVE (approvedSize, riskEvaluationId)
        API->>EG: executeWithIdempotency(approvedOrder)
        EG->>CAP: POST /api/v1/positions (CST + X-SECURITY-TOKEN)
        CAP-->>EG: 200 { dealReference }
        loop Confirm Poll (bounded backoff)
            EG->>CAP: GET /api/v1/confirms/{dealReference}
            CAP-->>EG: { dealStatus: ACCEPTED|REJECTED, dealId, level }
        end
        EG->>REC: reconcilePositionsAndWorkingOrders()
        REC->>CAP: GET /api/v1/positions + /accounts
        CAP-->>REC: Authoritative Broker State
        REC-->>WS: Broadcast updated snapshot + audit event
        EG-->>API: ExecutionResult (dealId, fillLevel, confirm)
        API-->>Trader: HTTP 200 Confirmed
    end
```
