# Demo Trading Acceptance Specification (Gate F)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-REL-001` |
| **Version** | `1.0.0` |
| **Status** | `BLOCKED` (Code Ready & Mock Verified; Awaiting Real Capital.com DEMO Credentials via UI) |
| **Date** | `2026-11-30` |

---

## 1. Purpose & Strict Truthfulness

Gate F validates that the complete ATHEER Trading Pro architecture executes cleanly against the **real Capital.com DEMO environment** (`https://demo-api-capital.backend-capital.com`), NOT merely against mock adapters. Until an actual minimum-size DEMO round-trip execution is captured and reconciled, Gate F remains `BLOCKED`.

## 2. Diagram 21 — End-to-End 25-Step Trading Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Platform Owner
    participant UI as React Workstation
    participant API as Express Backend
    participant CAP as Capital.com DEMO API
    participant WS as Market Data & Quant
    participant ORCH as Strategy Orchestrator
    participant RE as CentralRiskEngine
    participant EG as ExecutionGateway & OMS
    participant LIFE as TradeLifecycleEngine
    participant REC as Reconciliation & Audit

    Owner->>UI: 1. Open HTTPS Workstation & Sign In (Firebase Auth)
    Owner->>UI: 2. Enter Capital.com DEMO Credentials (UI Only)
    UI->>API: 3. POST /api/broker/connect (environment='demo')
    API->>CAP: 4. GET /encryptionKey + POST /session
    CAP-->>API: 5. Return CST + X-SECURITY-TOKEN (Stored Server-Side)
    API->>CAP: 6. GET /accounts + /positions + /workingorders
    API-->>UI: 7. Return SessionToken + WorkspaceSnapshot
    API->>CAP: 8. Connect WSS Stream (<= 40 Epics)
    CAP-->>WS: 9. Stream Real-Time Bid/Ask Quotes & Candles
    WS->>WS: 10. Compute 15 Indicators & Classify Regime
    WS-->>UI: 11. Broadcast Quote, Candle & Intelligence Snapshot
    ORCH->>ORCH: 12. Evaluate Armed Strategy Against Regime & Cooldown
    ORCH->>RE: 13. Submit Candidate Signal (BUY/SELL, Min Size, SL/TP)
    RE->>RE: 14. Validate 11 Fail-Closed Risk Checks + DEMO Guard
    RE-->>EG: 15. Issue RiskDecision (APPROVE / CLAMP)
    EG->>CAP: 16. POST /api/v1/positions (with Idempotency Key)
    CAP-->>EG: 17. Return { dealReference }
    EG->>CAP: 18. Poll GET /api/v1/confirms/:dealReference -> ACCEPTED (dealId)
    EG->>REC: 19. Reconcile Broker Positions & Account Balance
    REC-->>UI: 20. Broadcast Confirmed Position & Audit Event
    WS-->>LIFE: 21. Stream Subsequent Price Ticks
    LIFE->>RE: 22. Request Breakeven / Trailing Stop Tightening
    RE-->>EG: 23. Approve Tighter SL -> PUT /api/v1/positions/:dealId
    Owner->>UI: 24. Trigger Controlled Close (or Lifecycle Exit) -> DELETE /positions/:dealId
    API->>REC: 25. Final Reconcile + Activity/Transaction Verification (0 Drift)
```

## 3. Gate F Evidence Checklist (To Complete at Execution Time)

- [ ] Screenshot / JSON record of `POST /api/broker/connect` `environment: 'demo'` success.
- [ ] Selected 24/7 or open CFD instrument (e.g., `BTCUSD`) verified `marketStatus === 'TRADEABLE'` and `minDealSize` inspected.
- [ ] Minimum-size market order `dealReference`, `/confirms` `ACCEPTED` payload, and `dealId` recorded.
- [ ] Position SL/TP modification or controlled close `dealReference` + `/confirms` recorded.
- [ ] Final `POST /api/reconcile` shows `discrepancyCount === 0`.
