# Broker Adapter Contract (`IBrokerAdapter`)

| Attribute | Value |
| :--- | :--- |
| **Document ID** | `ATH-BRK-002` |
| **Version** | `1.0.0` |
| **Status** | `SPECIFIED` (Implemented via `CapitalComRestClient` in `server/capitalClient.ts`) |
| **Date** | `2026-11-30` |

---

## 1. Purpose

Decouple ATHEER domain engines (Strategy, Risk, OMS, Lifecycle, Reconciliation) from Capital.com wire formats so test mocks (`tests/tradingCore.test.ts`) and future multi-broker adapters share a strict TypeScript contract.

## 2. Canonical Interface Contract

```typescript
export interface IBrokerAdapter {
  readonly brokerId: 'CAPITAL_COM';
  readonly environment: 'demo' | 'live';

  connect(creds: BrokerCredentials): Promise<BrokerSessionContext>;
  disconnect(): Promise<void>;
  refreshSession(): Promise<void>;
  switchAccount(accountId: string): Promise<void>;

  getAccounts(): Promise<BrokerAccount[]>;
  getMarketDetails(epic: string): Promise<MarketDetails>;
  searchMarkets(params: { searchTerm?: string; epics?: string }): Promise<MarketSummary[]>;
  getHistoricalPrices(epic: string, resolution: Resolution, max: number): Promise<Candle[]>;

  getPositions(): Promise<PositionRecord[]>;
  getWorkingOrders(): Promise<WorkingOrderRecord[]>;
  placeMarketOrder(req: NormalizedMarketOrder): Promise<{ dealReference: string }>;
  placeWorkingOrder(req: NormalizedWorkingOrder): Promise<{ dealReference: string }>;
  modifyPosition(dealId: string, patch: PositionProtectionPatch): Promise<{ dealReference: string }>;
  closePosition(dealId: string): Promise<{ dealReference: string }>;
  modifyWorkingOrder(dealId: string, patch: WorkingOrderPatch): Promise<{ dealReference: string }>;
  cancelWorkingOrder(dealId: string): Promise<{ dealReference: string }>;
  getDealConfirmation(dealReference: string): Promise<DealConfirmation>;
}
```

## 3. Normalization Guarantees

- **No Raw Broker Secrets**: `BrokerSessionContext` exposes `accountId`, `environment`, and expiry timestamps—never `CST` or `X-SECURITY-TOKEN` outside the adapter/session boundary.
- **Deterministic Error Normalization**: HTTP 429, 401 session expiry, and market-closed rejections map to typed `BrokerAdapterError` codes.
