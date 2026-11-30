# WebSocket Contracts

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-API-003` |
| **Version** | `1.0.0` |
| **Status** | `IMPLEMENTED` (`/ws?token=...` in `server.ts` + `server/wsManager.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Connection & Session Binding

- **Endpoint**: `wss://<host>/ws?token=<x-session-token>` (dev: `ws://localhost:3000/ws?token=...`).
- **Auth Validation**: Rejects upgrades without a valid active `SessionManager` token (close code `4001`).
- **Keepalive**: Server maintains upstream Capital.com WebSocket heartbeat `{ "destination": "ping" }` every 60 seconds and reconnects with exponential backoff on socket drop.

## 2. Server-to-Client Event Schema (`WsBroadcastEvent`)

| Event `type` | Payload Structure | Trigger Source |
| :--- | :--- | :--- |
| `snapshot` | `{ type: 'snapshot', data: WorkspaceSnapshot }` | Initial connection, account switch, reconciliation |
| `quote` | `{ type: 'quote', data: QuoteSnapshot }` | Live Capital.com `quote` stream (`bid`, `ofr`, `mid`, `spread`, `timestamp`) |
| `candle` | `{ type: 'candle', data: { epic, resolution, candle } }` | Capital.com OHLC bar updates (`ohlc.event`) |
| `intelligence` | `{ type: 'intelligence', data: MarketIntelligenceSnapshot }` | Regime/indicator recomputation (`TRENDING`, `RANGING`, etc.) |
| `lifecycle` | `{ type: 'lifecycle', data: LifecycleActionEvent }` | Breakeven move, trailing stop tighten, time-exit, or ABNORMAL close |
| `ai_advisory` | `{ type: 'ai_advisory', data: AIAdvisoryRecord }` | Advisory-only Gemini synthesis |
| `audit` | `{ type: 'audit', data: AuditEvent }` | Risk decisions, order lifecycle, kill-switch alerts |
| `status` | `{ type: 'status', data: { wsConnected, latencyMs, activeSubscriptions } }` | Upstream WS health changes |

## 3. Upstream Capital.com Subscription Limits

- Maximum **40 concurrent instruments** per Capital.com WebSocket session.
- `SubscriptionManager` reserves priority slots for: (1) open position epics, (2) armed strategy epics, (3) active chart epic, and (4) user-pinned watchlist epics (evicting unpinned LRU entries when approaching 40).
