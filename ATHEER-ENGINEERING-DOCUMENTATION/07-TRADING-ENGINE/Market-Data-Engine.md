# Market Data Ingestion & Streaming Engine

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-TRD-001` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`server/wsManager.ts` + `SubscriptionManager`) + `SPECIFIED` (PG Partitioned Archive) |
| **Date** | `2026-11-30` |

---

## 1. Ingestion & Quota Management

Capital.com restricts each WebSocket session to **40 concurrent instruments** (`quote` and `ohlc.event`). `SubscriptionManager` enforces deterministic priority allocation:
1. **Tier 1 (Non-Evictable)**: Open position epics + armed strategy epics.
2. **Tier 2**: Active workstation chart epic & resolution.
3. **Tier 3 (LRU Evictable)**: Pinned watchlist instruments.

Every incoming tick is normalized (`bid`, `ask`, `mid = (bid + ask)/2`, `spread = ask - bid`, `spreadPct = spread / mid * 100`), checked for staleness (`maxAgeMs`), and cached alongside rolling OHLCV candle buffers.

## 2. Diagram 8 — Market-Data Ingestion Pipeline

```mermaid
flowchart LR
    CAPWS["Capital.com WSS\n(quote + ohlc.event)"] --> PARSE["Stream Parser & Normalizer\n(bid, ask, mid, spreadPct)"]
    CAPREST["Capital.com REST\nGET /api/v1/prices/:epic"] --> HIST["Historical Candle Hydration\n(MINUTE..DAY)"]

    PARSE --> STALE{"Stale / Outlier\nGuard?"}
    STALE -->|"Valid Tick"| CACHE["In-Memory Quote & Candle Cache\n(SessionManager)"]
    STALE -->|"Stale / Zero Bid"| FLAG["Mark QUOTE_STALE\nFail-Closed Risk Flag"]

    HIST --> CACHE
    CACHE --> QUANT["QuantitativeEngine\n(Indicators & Regime)"]
    CACHE --> UIWS["Client /ws Broadcast"]
    CACHE -.->|"Phase 5 Target"| PG["PostgreSQL Partitioned\nmarket_data_ticks & candles"]
```
