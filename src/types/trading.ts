export type BrokerEnvironment = 'demo' | 'live';

export type ChartResolution =
  | 'MINUTE'
  | 'MINUTE_5'
  | 'MINUTE_15'
  | 'MINUTE_30'
  | 'HOUR'
  | 'HOUR_4'
  | 'DAY'
  | 'WEEK';

export type OrderDirection = 'BUY' | 'SELL';
export type WorkingOrderType = 'LIMIT' | 'STOP';

export type OrderLifecycleState =
  | 'PENDING_RISK'
  | 'REJECTED'
  | 'APPROVED'
  | 'SUBMITTED'
  | 'PENDING_CONFIRMATION'
  | 'CONFIRMED'
  | 'BROKER_REJECTED'
  | 'UNRESOLVED';

export interface BrokerAccount {
  accountId: string;
  accountName: string;
  accountType: string;
  preferred: boolean;
  currency: string;
  symbol: string;
  status: string;
  balance: {
    balance: number;
    deposit: number;
    profitLoss: number;
    available: number;
  };
}

export interface AccountPreferences {
  hedgingMode: boolean;
  leverages?: Record<string, { current: number; available: number[] }>;
}

export interface BrokerSessionInfo {
  connected: boolean;
  environment: BrokerEnvironment;
  currentAccountId: string;
  clientId?: string;
  currencyIsoCode?: string;
  timezoneOffset?: number;
  accounts: BrokerAccount[];
  preferences: AccountPreferences | null;
  serverTime?: string;
  restLatencyMs?: number;
  wsConnected: boolean;
  lastKeepaliveAt: number | null;
}

export interface MarketInstrument {
  epic: string;
  instrumentName: string;
  instrumentType: string;
  marketStatus: string;
  symbol?: string;
  currency?: string;
  lotSize?: number;
  scalingFactor?: number;
  marginFactor?: number;
  marginFactorUnit?: string;
  bid?: number;
  offer?: number;
  high?: number;
  low?: number;
  percentageChange?: number;
  netChange?: number;
  minDealSize?: number;
  maxDealSize?: number;
  minStopOrProfitDistance?: number;
  minStepDistance?: number;
  stopLimitEligible: boolean;
  guaranteedStopAllowed: boolean;
  trailingStopAllowed: boolean;
  streamingPricesAvailable: boolean;
  updateTimeUTC?: string;
  openingHours?: Record<string, string[]>;
}

export interface MarketNode {
  id: string;
  name: string;
}

export interface LiveQuote {
  epic: string;
  bid: number;
  offer: number;
  spread: number;
  spreadPct: number;
  bidQty?: number;
  offerQty?: number;
  timestamp: number;
  receivedAt: number;
  productType?: string;
}

export interface OhlcCandle {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ClientSentiment {
  marketId: string;
  longPositionPercentage: number;
  shortPositionPercentage: number;
}

export interface PositionRecord {
  dealId: string;
  dealReference?: string;
  epic: string;
  instrumentName: string;
  instrumentType: string;
  direction: OrderDirection;
  size: number;
  level: number;
  bid?: number;
  offer?: number;
  upl?: number;
  currency: string;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
  trailingStop?: boolean;
  createdDateUTC: string;
  marketStatus: string;
}

export interface WorkingOrderRecord {
  dealId: string;
  epic: string;
  instrumentName: string;
  direction: OrderDirection;
  orderSize: number;
  orderLevel: number;
  type: WorkingOrderType;
  timeInForce?: string;
  goodTillDate?: string;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
  currency: string;
  createdDateUTC: string;
}

export interface OrderLedgerRecord {
  internalOrderId: string;
  idempotencyKey: string;
  source: 'MANUAL' | 'STRATEGY';
  strategyId?: string;
  strategyName?: string;
  epic: string;
  orderKind: 'MARKET' | 'LIMIT' | 'STOP';
  direction: OrderDirection;
  size: number;
  requestedLevel?: number;
  stopLevel?: number;
  profitLevel?: number;
  state: OrderLifecycleState;
  dealReference?: string;
  dealId?: string;
  reason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ActivityItem {
  dateUTC: string;
  dealId: string;
  epic: string;
  type: string;
  status: string;
  description?: string;
  details?: Record<string, unknown>;
}

export interface TransactionItem {
  dateUTC: string;
  instrumentName?: string;
  size?: string;
  currency: string;
  transactionType: string;
  status?: string;
  reference?: string;
}

export type StrategyTemplateId =
  | 'EMA_CROSSOVER'
  | 'RSI_MEAN_REVERSION'
  | 'ATR_BREAKOUT'
  | 'MACD_MOMENTUM';

export interface StrategyParameters {
  fastPeriod: number;
  slowPeriod: number;
  rsiPeriod: number;
  rsiOversold: number;
  rsiOverbought: number;
  atrPeriod: number;
  breakoutLookback: number;
  atrMultiplier: number;
  macdSignalPeriod: number;
  stopDistancePct: number;
  takeProfitPct: number;
}

export interface IndicatorSnapshot {
  lastPrice: number;
  emaFast?: number;
  emaSlow?: number;
  rsi?: number;
  atr?: number;
  macdLine?: number;
  macdSignal?: number;
  macdHistogram?: number;
  channelHigh?: number;
  channelLow?: number;
  computedAt: number;
}

export interface StrategySignalEvent {
  id: string;
  strategyId: string;
  strategyName: string;
  epic: string;
  direction: OrderDirection | 'HOLD';
  reason: string;
  price: number;
  timestamp: number;
  routedToRisk: boolean;
  orderId?: string;
}

export interface StrategyConfig {
  id: string;
  name: string;
  template: StrategyTemplateId;
  epic: string;
  resolution: ChartResolution;
  orderSize: number;
  maxCapitalExposure: number;
  enabled: boolean;
  armed: boolean;
  parameters: StrategyParameters;
  lastIndicator: IndicatorSnapshot | null;
  lastSignal: StrategySignalEvent | null;
  lastEvaluatedAt: number | null;
  lastOrderAt: number | null;
  ordersSubmittedCount: number;
}

export interface RiskPolicy {
  killSwitchActive: boolean;
  maxDailyLoss: number;
  maxGrossExposure: number;
  maxSingleOrderSize: number;
  maxOpenPositions: number;
  maxFeedStalenessMs: number;
  minSecondsBetweenStrategyOrders: number;
  haltOnReconciliationMismatch: boolean;
}

export interface RiskDecisionAudit {
  id: string;
  timestamp: number;
  internalOrderId: string;
  source: 'MANUAL' | 'STRATEGY';
  strategyId?: string;
  epic: string;
  direction: OrderDirection;
  size: number;
  approved: boolean;
  reasons: string[];
  estimatedExposure: number;
}

export interface ReconciliationReport {
  checkedAt: number;
  brokerPositionCount: number;
  brokerWorkingOrderCount: number;
  unresolvedOrdersCount: number;
  discrepancies: string[];
  inSync: boolean;
}

export interface StreamBudgetState {
  subscribedEpics: string[];
  pinnedEpics: string[];
  maxStreams: number;
  activeChartEpic: string | null;
  activeChartResolution: ChartResolution;
}

export interface SystemHealth {
  environment: BrokerEnvironment | null;
  restConnected: boolean;
  wsConnected: boolean;
  subscribedCount: number;
  maxStreams: number;
  killSwitchActive: boolean;
  reconciliationInSync: boolean;
  lastReconciledAt: number | null;
  staleEpicsCount: number;
}

export interface WorkspaceSnapshot {
  session: BrokerSessionInfo;
  streamBudget: StreamBudgetState;
  quotes: Record<string, LiveQuote>;
  instruments: Record<string, MarketInstrument>;
  positions: PositionRecord[];
  workingOrders: WorkingOrderRecord[];
  orderLedger: OrderLedgerRecord[];
  strategies: StrategyConfig[];
  signals: StrategySignalEvent[];
  riskPolicy: RiskPolicy;
  riskAudits: RiskDecisionAudit[];
  reconciliation: ReconciliationReport | null;
  health: SystemHealth;
}

export type WsServerEvent =
  | { type: 'snapshot'; payload: WorkspaceSnapshot }
  | { type: 'quote'; payload: LiveQuote }
  | { type: 'candle'; payload: { epic: string; resolution: ChartResolution; candle: OhlcCandle } }
  | { type: 'strategies'; payload: { strategies: StrategyConfig[]; signals: StrategySignalEvent[] } }
  | { type: 'orders'; payload: { orderLedger: OrderLedgerRecord[]; positions: PositionRecord[]; workingOrders: WorkingOrderRecord[] } }
  | { type: 'risk'; payload: { riskPolicy: RiskPolicy; riskAudits: RiskDecisionAudit[] } }
  | { type: 'reconciliation'; payload: ReconciliationReport }
  | { type: 'health'; payload: SystemHealth }
  | { type: 'session_closed'; payload: { reason: string } };
