# Entity Relationship Diagram (ERD)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-DB-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Target PostgreSQL 16 Schema) |
| **Date** | `2026-11-30` |

---

## Diagram 18 — Database Entity Relationship Diagram

```mermaid
erDiagram
    ROLES ||--o{ PERMISSIONS : grants
    ROLES ||--o{ USERS : assigns
    USERS ||--o{ API_CREDENTIAL_REFS : owns_refs
    USERS ||--o{ BROKER_CONNECTIONS : initiates
    USERS ||--o{ STRATEGIES : authors
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ AUDIT_LOGS : triggers

    ACCOUNT_ENVIRONMENTS ||--o{ API_CREDENTIAL_REFS : scopes
    ACCOUNT_ENVIRONMENTS ||--o{ BROKER_CONNECTIONS : isolates
    ACCOUNT_ENVIRONMENTS ||--o{ BROKER_ACCOUNTS : isolates
    ACCOUNT_ENVIRONMENTS ||--o{ ORDERS : enforces_guard

    API_CREDENTIAL_REFS ||--o{ BROKER_CONNECTIONS : authenticates
    BROKER_CONNECTIONS ||--o{ BROKER_ACCOUNTS : exposes
    BROKER_ACCOUNTS ||--o{ ACCOUNT_SNAPSHOTS : records
    BROKER_ACCOUNTS ||--o{ RISK_EVALUATIONS : constrains
    BROKER_ACCOUNTS ||--o{ ORDERS : submits
    BROKER_ACCOUNTS ||--o{ POSITIONS : holds
    BROKER_ACCOUNTS ||--o{ TRANSACTIONS : settles
    BROKER_ACCOUNTS ||--o{ RECONCILIATION_RECORDS : verifies

    INSTRUMENTS ||--o{ MARKET_DATA_TICKS : streams
    INSTRUMENTS ||--o{ HISTORICAL_CANDLES : aggregates
    INSTRUMENTS ||--o{ INDICATORS : computes
    INSTRUMENTS ||--o{ STRATEGIES : trades
    INSTRUMENTS ||--o{ TRADING_SIGNALS : targets
    INSTRUMENTS ||--o{ AI_DECISIONS : advises
    INSTRUMENTS ||--o{ ORDERS : references

    STRATEGIES ||--o{ STRATEGY_CONFIGURATIONS : versions
    STRATEGIES ||--o{ TRADING_SIGNALS : emits
    STRATEGIES ||--o{ ORDERS : initiates
    STRATEGIES ||--o{ POSITIONS : owns

    TRADING_SIGNALS ||--o| RISK_EVALUATIONS : passes_to
    RISK_EVALUATIONS ||--o| ORDERS : authorizes
    ORDERS ||--o{ EXECUTIONS : produces
    POSITIONS ||--o{ POSITION_EVENTS : logs_lifecycle
```

---

## Cardinality & Referential Integrity Rules

1. **Strict Environment Isolation**: Every `broker_connections`, `broker_accounts`, `strategies`, `risk_evaluations`, `orders`, `positions`, and `reconciliation_records` row carries `environment_code IN ('DEMO', 'LIVE')`. Cross-environment foreign joins are prohibited by application invariants and composite integrity checks.
2. **Risk-Before-Order Guarantee**: `orders.risk_evaluation_id` is `NOT NULL REFERENCES risk_evaluations(id)`. No order record can exist without a prior `APPROVE` or `CLAMP` Risk Engine decision.
3. **Immutable Chain**: `risk_evaluations`, `executions`, `position_events`, and `audit_logs` do not support updates or deletes at the database trigger layer.
