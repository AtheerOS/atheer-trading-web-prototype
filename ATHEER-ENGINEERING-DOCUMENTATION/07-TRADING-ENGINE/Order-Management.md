# Order Management System (OMS) Specification

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-005` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/executionGateway.ts`) + `SPECIFIED` (PG State Persistence) |
| **Date** | `2026-11-30` |

---

## 1. Order Invariants

1. Every order has a globally unique `clientOrderId` and `idempotencyKey`.
2. Orders cannot skip `RISK_CHECKING`; direct submission to `SUBMITTED` without a `RiskDecision` (`APPROVE`/`CLAMP`) throws a fatal invariant error.
3. Terminal states (`RISK_REJECTED`, `CONFIRMED`, `REJECTED_BY_BROKER`, `CANCELLED`) are immutable.

## 2. Diagram 15 — Order Lifecycle State Diagram

```mermaid
stateDiagram-v2
    [*] --> CREATED : Signal or Ticket Received
    CREATED --> RISK_CHECKING : Submit to CentralRiskEngine
    RISK_CHECKING --> RISK_REJECTED : Failed Risk / Live Locked / Kill Switch
    RISK_CHECKING --> SUBMITTED : Risk APPROVED or CLAMPED

    SUBMITTED --> PENDING_CONFIRMATION : Broker Returned dealReference
    SUBMITTED --> RECONCILE_REQUIRED : Timeout / Ambiguous Transport Error

    PENDING_CONFIRMATION --> CONFIRMED : /confirms dealStatus == ACCEPTED
    PENDING_CONFIRMATION --> REJECTED_BY_BROKER : /confirms dealStatus == REJECTED
    PENDING_CONFIRMATION --> RECONCILE_REQUIRED : Confirm Poll Exhausted

    CONFIRMED --> CANCELLED : Working Order Cancelled Before Fill
    RECONCILE_REQUIRED --> CONFIRMED : Matched via GET /positions
    RECONCILE_REQUIRED --> REJECTED_BY_BROKER : Absent After Reconciliation

    RISK_REJECTED --> [*]
    REJECTED_BY_BROKER --> [*]
    CANCELLED --> [*]
```
