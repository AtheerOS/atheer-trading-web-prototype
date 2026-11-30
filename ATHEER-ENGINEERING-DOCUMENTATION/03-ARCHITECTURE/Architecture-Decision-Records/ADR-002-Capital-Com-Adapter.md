# ADR-002: Capital.com Broker Integration via Isolated Adapter Pattern

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-ADR-002` |
| **Status** | `PROPOSED` (`IMPLEMENTED` in `server/capitalClient.ts` & `server/wsManager.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Context

The platform targets Capital.com Open API (DEMO and LIVE environments) as the execution and market-data venue, while requiring architectural extensibility for future multi-broker support and deterministic unit/integration testing without live network dependency.

## 2. Decision

Isolate all Capital.com REST (`api-capital.backend-capital.com` / `demo-api-capital.backend-capital.com`) and WebSocket (`wss://api-streaming-capital.backend-capital.com/connect`) protocol details behind `CapitalComRestClient` and `CapitalWebSocketManager` (formalized under the `IBrokerAdapter` contract in `06-BROKER-INTEGRATION/Broker-Adapter-Contract.md`). Domain engines (Strategy, Risk, OMS, Lifecycle) never craft raw HTTP payloads or parse Capital.com-specific error envelopes directly.

## 3. Consequences

- **Positive**: Swappable mock adapter in `tests/tradingCore.test.ts`, centralized handling of Capital.com `CST` / `X-SECURITY-TOKEN` 10-minute session refresh, global 10 req/s and order 0.1s/1,000 req/hr rate limits, 40-instrument WS subscription cap, and deal-confirmation polling (`GET /api/v1/confirms/:dealReference`).
- **Negative**: Broker-specific fields not normalized by the adapter require explicit mapping updates whenever Capital.com updates API payloads.
