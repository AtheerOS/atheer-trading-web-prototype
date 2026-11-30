# Emergency Controls, Kill Switch & Circuit Breakers

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-RSK-004` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`POST /api/risk/kill-switch` & `server/riskEngine.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Emergency Control Triggers

1. **Manual Owner Kill Switch**: Immediate UI trigger (`Kill Switch` red header control -> `POST /api/risk/kill-switch`).
2. **Automatic Daily Loss Circuit Breaker**: Triggered by `CentralRiskEngine` when `DailyLossPct >= policy.maxDailyLossPct`.
3. **Broker Desync / Failure Circuit Breaker**: Triggered when reconciliation identifies unresolvable state drift or sustained 5xx/401 failures (`POST /api/reconcile` failure escalation).

## 2. Diagram 23 — Emergency Stop Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Platform Owner / Daily Loss Monitor
    participant API as Express /api/risk/kill-switch
    participant RE as CentralRiskEngine
    participant ORCH as StrategyOrchestrator
    participant EG as ExecutionGateway
    participant CAP as Capital.com REST
    participant WS as Workstation WS & Audit

    Owner->>API: Trigger Kill Switch (reason, optional flattenAll)
    API->>RE: engageKillSwitch(reason)
    RE->>ORCH: Disarm ALL Armed Strategies Immediately
    ORCH-->>RE: All Strategies Disarmed
    RE-->>API: KillSwitchState = ACTIVE (Blocks all new Risk Approvals)

    opt Operator Requests Emergency Flatten (flattenAll = true)
        API->>EG: Close All Open Positions + Cancel Working Orders
        loop Each Open Position / Working Order
            EG->>CAP: DELETE /api/v1/positions/:dealId or /workingorders/:id
            CAP-->>EG: { dealReference } -> Confirm Poll
        end
    end

    API->>WS: Broadcast Critical Audit + Snapshot (KILL_SWITCH_ENGAGED)
    WS-->>Owner: Workstation Locked Banner + Audit Record
```
