import type {
  ActivityItem,
  AiAdvisoryInsight,
  BacktestSummary,
  BrokerEnvironment,
  BrokerSessionInfo,
  ChartResolution,
  ClientSentiment,
  LifecycleEventRecord,
  MarketInstrument,
  MarketIntelligenceReport,
  MarketNode,
  OhlcCandle,
  OrderDirection,
  OrderLedgerRecord,
  PositionLifecycleState,
  ReconciliationReport,
  RiskDecisionAudit,
  RiskPolicy,
  StrategyConfig,
  StrategyParameters,
  StrategyTemplateId,
  StreamBudgetState,
  TransactionItem,
  WorkingOrderType,
  WorkspaceSnapshot,
  WsServerEvent,
} from '../types/trading';

// Strictly held in JS memory (never persisted to localStorage/sessionStorage)
let activeSessionToken: string | null = null;

export function getSessionToken(): string | null {
  return activeSessionToken;
}

export function setSessionToken(token: string | null): void {
  activeSessionToken = token;
}

export class BrokerApiError extends Error {
  errorCode?: string;

  constructor(message: string, errorCode?: string) {
    super(message);
    this.name = 'BrokerApiError';
    this.errorCode = errorCode;
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  if (activeSessionToken) {
    headers.Authorization = `Bearer ${activeSessionToken}`;
  }

  const res = await fetch(path, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string' && data.error
        ? data.error
        : `Request failed with status ${res.status}`;
    const errorCode = typeof data?.errorCode === 'string' ? data.errorCode : undefined;
    throw new BrokerApiError(message, errorCode);
  }
  return data as T;
}

export async function pingCapitalEndpoint(
  environment: BrokerEnvironment,
): Promise<{ environment: BrokerEnvironment; serverTime: string; latencyMs: number }> {
  return apiRequest(`/api/broker/ping-endpoint?environment=${environment}`);
}

export async function connectBroker(params: {
  environment: BrokerEnvironment;
  apiKey: string;
  identifier: string;
  password: string;
}): Promise<{ sessionToken: string; snapshot: WorkspaceSnapshot }> {
  const result = await apiRequest<{ sessionToken: string; snapshot: WorkspaceSnapshot }>(
    '/api/broker/connect',
    {
      method: 'POST',
      body: JSON.stringify({
        ...params,
        previousSessionToken: activeSessionToken ?? undefined,
      }),
    },
  );
  activeSessionToken = result.sessionToken;
  return result;
}

export async function disconnectBroker(): Promise<void> {
  if (!activeSessionToken) return;
  try {
    await apiRequest('/api/broker/disconnect', { method: 'POST' });
  } finally {
    activeSessionToken = null;
  }
}

export async function fetchWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  return apiRequest('/api/workspace/snapshot');
}

export async function hydrateWorkspaceState(payload: {
  strategies?: StrategyConfig[];
  riskPolicy?: Partial<RiskPolicy>;
  orderLedger?: OrderLedgerRecord[];
  lifecycleEvents?: LifecycleEventRecord[];
  riskAudits?: RiskDecisionAudit[];
}): Promise<WorkspaceSnapshot> {
  const res = await apiRequest<{ snapshot: WorkspaceSnapshot }>('/api/workspace/hydrate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.snapshot;
}

export async function switchBrokerAccount(accountId: string): Promise<BrokerSessionInfo> {
  return apiRequest('/api/broker/account', {
    method: 'PUT',
    body: JSON.stringify({ accountId }),
  });
}

export async function searchMarkets(searchTerm?: string): Promise<MarketInstrument[]> {
  const qs = searchTerm ? `?searchTerm=${encodeURIComponent(searchTerm)}` : '';
  const res = await apiRequest<{ markets: MarketInstrument[] }>(`/api/markets${qs}`);
  return res.markets;
}

export async function fetchMarketNavigation(
  nodeId?: string,
): Promise<{ nodes: MarketNode[]; markets: MarketInstrument[] }> {
  const qs = nodeId ? `?nodeId=${encodeURIComponent(nodeId)}` : '';
  return apiRequest(`/api/markets/navigation${qs}`);
}

export async function fetchMarketDetails(epic: string): Promise<MarketInstrument> {
  const res = await apiRequest<{ instrument: MarketInstrument }>(
    `/api/markets/${encodeURIComponent(epic)}`,
  );
  return res.instrument;
}

export async function selectChartInstrument(
  epic: string,
  resolution: ChartResolution,
): Promise<{
  instrument: MarketInstrument;
  candles: OhlcCandle[];
  sentiment: ClientSentiment | null;
}> {
  return apiRequest('/api/chart/select', {
    method: 'POST',
    body: JSON.stringify({ epic, resolution }),
  });
}

export async function setStreamPinned(epic: string, pinned: boolean): Promise<StreamBudgetState> {
  const res = await apiRequest<{ streamBudget: StreamBudgetState }>('/api/stream/pin', {
    method: 'POST',
    body: JSON.stringify({ epic, pinned }),
  });
  return res.streamBudget;
}

export async function submitMarketOrder(input: {
  epic: string;
  direction: OrderDirection;
  size: number;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
  trailingStop?: boolean;
  stopDistance?: number;
  idempotencyKey?: string;
}): Promise<OrderLedgerRecord> {
  const res = await apiRequest<{ order: OrderLedgerRecord }>('/api/orders/market', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.order;
}

export async function submitWorkingOrder(input: {
  epic: string;
  direction: OrderDirection;
  size: number;
  level: number;
  type: WorkingOrderType;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
  idempotencyKey?: string;
}): Promise<OrderLedgerRecord> {
  const res = await apiRequest<{ order: OrderLedgerRecord }>('/api/orders/working', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.order;
}

export async function modifyPosition(
  dealId: string,
  updates: { stopLevel?: number | null; profitLevel?: number | null; guaranteedStop?: boolean; trailingStop?: boolean },
): Promise<{ dealReference: string; status: string }> {
  return apiRequest(`/api/positions/${encodeURIComponent(dealId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function closePosition(dealId: string): Promise<{ dealReference: string; status: string }> {
  return apiRequest(`/api/positions/${encodeURIComponent(dealId)}`, {
    method: 'DELETE',
  });
}

export async function modifyWorkingOrder(
  dealId: string,
  updates: { level?: number; stopLevel?: number | null; profitLevel?: number | null },
): Promise<{ dealReference: string; status: string }> {
  return apiRequest(`/api/workingorders/${encodeURIComponent(dealId)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function cancelWorkingOrder(
  dealId: string,
): Promise<{ dealReference: string; status: string }> {
  return apiRequest(`/api/workingorders/${encodeURIComponent(dealId)}`, {
    method: 'DELETE',
  });
}

export async function fetchActivityHistory(): Promise<ActivityItem[]> {
  const res = await apiRequest<{ activities: ActivityItem[] }>('/api/history/activity');
  return res.activities;
}

export async function fetchTransactionHistory(): Promise<TransactionItem[]> {
  const res = await apiRequest<{ transactions: TransactionItem[] }>('/api/history/transactions');
  return res.transactions;
}

export async function createStrategy(input: {
  name: string;
  template: StrategyTemplateId;
  epic: string;
  resolution: ChartResolution;
  orderSize: number;
  maxCapitalExposure: number;
  parameters?: Partial<StrategyParameters>;
}): Promise<StrategyConfig> {
  const res = await apiRequest<{ strategy: StrategyConfig }>('/api/strategies', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.strategy;
}

export async function updateStrategy(
  id: string,
  updates: Partial<
    Pick<
      StrategyConfig,
      'name' | 'epic' | 'resolution' | 'orderSize' | 'maxCapitalExposure' | 'enabled' | 'parameters'
    >
  >,
): Promise<StrategyConfig> {
  const res = await apiRequest<{ strategy: StrategyConfig }>(
    `/api/strategies/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
  );
  return res.strategy;
}

export async function setStrategyArmed(id: string, armed: boolean): Promise<StrategyConfig> {
  const res = await apiRequest<{ strategy: StrategyConfig }>(
    `/api/strategies/${encodeURIComponent(id)}/arm`,
    {
      method: 'PATCH',
      body: JSON.stringify({ armed }),
    },
  );
  return res.strategy;
}

export async function deleteStrategy(id: string): Promise<void> {
  await apiRequest(`/api/strategies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function runStrategyBacktestApi(id: string): Promise<BacktestSummary> {
  const res = await apiRequest<{ backtest: BacktestSummary }>(
    `/api/strategies/${encodeURIComponent(id)}/backtest`,
    { method: 'POST' },
  );
  return res.backtest;
}

export async function fetchMarketIntelligence(
  epic: string,
  resolution: ChartResolution = 'MINUTE_15',
): Promise<MarketIntelligenceReport | null> {
  const res = await apiRequest<{ report: MarketIntelligenceReport | null }>(
    `/api/intelligence/${encodeURIComponent(epic)}?resolution=${encodeURIComponent(resolution)}`,
  );
  return res.report;
}

export async function requestAiAdvisory(): Promise<AiAdvisoryInsight> {
  const res = await apiRequest<{ advisory: AiAdvisoryInsight }>('/api/intelligence/ai-advisory', {
    method: 'POST',
  });
  return res.advisory;
}

export async function updatePositionLifecycleConfig(
  dealId: string,
  updates: { autoManaged?: boolean; trailingMode?: 'ATR_DYNAMIC' | 'STRUCTURE' | 'OFF' },
): Promise<PositionLifecycleState> {
  const res = await apiRequest<{ lifecycleState: PositionLifecycleState }>(
    `/api/positions/${encodeURIComponent(dealId)}/lifecycle`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
  );
  return res.lifecycleState;
}

export async function evaluatePositionsLifecycle(): Promise<LifecycleEventRecord[]> {
  const res = await apiRequest<{ events: LifecycleEventRecord[] }>('/api/lifecycle/evaluate', {
    method: 'POST',
  });
  return res.events;
}

export async function updateRiskPolicy(updates: Partial<RiskPolicy>): Promise<RiskPolicy> {
  const res = await apiRequest<{ riskPolicy: RiskPolicy }>('/api/risk/policy', {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  return res.riskPolicy;
}

export async function toggleKillSwitch(
  active: boolean,
): Promise<{ riskPolicy: RiskPolicy; strategies: StrategyConfig[] }> {
  return apiRequest('/api/risk/kill-switch', {
    method: 'POST',
    body: JSON.stringify({ active }),
  });
}

export async function runBrokerReconciliation(): Promise<ReconciliationReport> {
  const res = await apiRequest<{ reconciliation: ReconciliationReport }>('/api/reconcile', {
    method: 'POST',
  });
  return res.reconciliation;
}

export function openWorkspaceSocket(
  token: string,
  onEvent: (event: WsServerEvent) => void,
  onConnectionChange: (connected: boolean) => void,
): () => void {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: number | null = null;

  const connect = () => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
    ws = new WebSocket(url);

    ws.onopen = () => {
      onConnectionChange(true);
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as WsServerEvent;
        onEvent(parsed);
      } catch {
        // ignore malformed message
      }
    };

    ws.onclose = () => {
      onConnectionChange(false);
      if (!closedByCaller) {
        reconnectTimer = window.setTimeout(connect, 2500);
      }
    };

    ws.onerror = () => {
      onConnectionChange(false);
    };
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (ws) {
      ws.close();
      ws = null;
    }
  };
}
