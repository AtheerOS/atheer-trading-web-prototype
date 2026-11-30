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
  source: 'MANUAL' | 'STRATEGY' | 'LIFECYCLE';
  action?: 'OPEN' | 'CLOSE' | 'MODIFY' | 'CANCEL';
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
  reservedExposure?: number;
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
  | 'MACD_MOMENTUM'
  | 'PULLBACK_TREND'
  | 'VOLATILITY_SQUEEZE'
  | 'MULTI_TIMEFRAME'
  | 'AI_ASSISTED';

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
  supertrendPeriod?: number;
  supertrendMultiplier?: number;
  bbPeriod?: number;
  bbStdDev?: number;
  zScoreThreshold?: number;
  trailingStopAtrMult?: number;
  enableAutoLifecycle?: boolean;
}

export interface MarketStructureSummary {
  swingHigh?: number;
  swingLow?: number;
  structureBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  bosDetected: boolean;
  chochDetected: boolean;
}

export interface IndicatorSnapshot {
  lastPrice: number;
  emaFast?: number;
  emaSlow?: number;
  smaFast?: number;
  smaSlow?: number;
  supertrend?: number;
  supertrendDirection?: 'UP' | 'DOWN';
  rsi?: number;
  stochasticK?: number;
  stochasticD?: number;
  cci?: number;
  atr?: number;
  macdLine?: number;
  macdSignal?: number;
  macdHistogram?: number;
  channelHigh?: number;
  channelLow?: number;
  bollingerUpper?: number;
  bollingerMiddle?: number;
  bollingerLower?: number;
  bollingerBandwidth?: number;
  keltnerUpper?: number;
  keltnerLower?: number;
  vwap?: number;
  obv?: number;
  kama?: number;
  zScore?: number;
  rollingVolatility?: number;
  adx?: number;
  marketStructure?: MarketStructureSummary;
  computedAt: number;
}

export type MarketRegimeType =
  | 'TRENDING'
  | 'RANGING'
  | 'HIGH_VOLATILITY'
  | 'LOW_VOLATILITY'
  | 'REVERSAL'
  | 'ABNORMAL';

export interface TimeframeIntelligenceSummary {
  resolution: ChartResolution;
  trend: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  rsi?: number;
  regime: MarketRegimeType;
}

export interface MarketIntelligenceReport {
  epic: string;
  resolution: ChartResolution;
  timestamp: number;
  regime: MarketRegimeType;
  confidence: number;
  trendDirection: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  trendStrength: number;
  volatilityState: 'LOW' | 'NORMAL' | 'HIGH' | 'EXTREME';
  atrPct: number;
  zScore: number;
  momentumScore: number;
  supportLevels: number[];
  resistanceLevels: number[];
  structureBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  marketStatus: string;
  tradeableNow: boolean;
  liquiditySpreadPct: number;
  sentimentLongPct?: number;
  sentimentShortPct?: number;
  anomalies: string[];
  multiTimeframe: TimeframeIntelligenceSummary[];
  indicators: IndicatorSnapshot;
}

export interface CorrelationPair {
  epicA: string;
  epicB: string;
  correlation: number;
}

export type StrategyOrchestratorStatus =
  | 'ELIGIBLE'
  | 'REGIME_FILTERED'
  | 'CONFLICT_SUPPRESSED'
  | 'CORRELATION_CAPPED'
  | 'AUTO_SUSPENDED';

export interface BacktestSummary {
  ranAt: number;
  barsEvaluated: number;
  totalTrades: number;
  winRatePct: number;
  profitFactor: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  sharpeEstimate: number;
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
  version?: number;
  orchestratorStatus?: StrategyOrchestratorStatus;
  orchestratorReason?: string;
  lastBacktest?: BacktestSummary | null;
  parameters: StrategyParameters;
  lastIndicator: IndicatorSnapshot | null;
  lastSignal: StrategySignalEvent | null;
  lastEvaluatedAt: number | null;
  lastOrderAt: number | null;
  ordersSubmittedCount: number;
}

export type LifecycleStage = 'ENTRY' | 'PROTECT' | 'TRAIL' | 'RE_EVALUATE' | 'EXIT';

export interface LifecycleEventRecord {
  eventId: string;
  dealId: string;
  epic: string;
  stage: LifecycleStage;
  action: string;
  reason: string;
  previousStopLevel?: number;
  newStopLevel?: number;
  previousProfitLevel?: number;
  newProfitLevel?: number;
  unrealizedPnl?: number;
  orderId?: string;
  timestamp: number;
}

export interface PositionLifecycleState {
  dealId: string;
  epic: string;
  autoManaged: boolean;
  stage: LifecycleStage;
  trailingMode: 'ATR_DYNAMIC' | 'STRUCTURE' | 'OFF';
  healthScore: number;
  thesisStatus: 'INTACT' | 'WEAKENING' | 'INVALIDATED';
  lastEvaluatedAt: number;
  lastActionNote: string;
  initialStopLevel?: number;
  initialProfitLevel?: number;
}

export interface AiAdvisoryInsight {
  generatedAt: number;
  model: string;
  marketSummary: string;
  regimeValidation: string;
  topStrategyRecommendations: Array<{
    strategyId: string;
    verdict: 'BOOST' | 'KEEP' | 'CAUTION' | 'PAUSE';
    rationale: string;
  }>;
  openPositionGuidance: Array<{
    dealId: string;
    epic: string;
    posture: 'HOLD' | 'TIGHTEN_STOP' | 'TAKE_PARTIAL_OR_EXIT';
    rationale: string;
  }>;
  anomalyAlerts: string[];
  advisoryDisclaimer: string;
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
  maxCorrelationExposure?: number;
  autoLifecycleManagement?: boolean;
}

export interface RiskDecisionAudit {
  id: string;
  timestamp: number;
  internalOrderId: string;
  source: 'MANUAL' | 'STRATEGY' | 'LIFECYCLE';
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
  liveExecutionAllowed: boolean;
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
  marketIntelligence?: Record<string, MarketIntelligenceReport>;
  correlations?: CorrelationPair[];
  lifecycleStates?: Record<string, PositionLifecycleState>;
  lifecycleEvents?: LifecycleEventRecord[];
  aiAdvisory?: AiAdvisoryInsight | null;
}

export type WsServerEvent =
  | { type: 'snapshot'; payload: WorkspaceSnapshot }
  | { type: 'quote'; payload: LiveQuote }
  | { type: 'candle'; payload: { epic: string; resolution: ChartResolution; candle: OhlcCandle } }
  | { type: 'strategies'; payload: { strategies: StrategyConfig[]; signals: StrategySignalEvent[] } }
  | {
      type: 'orders';
      payload: {
        orderLedger: OrderLedgerRecord[];
        positions: PositionRecord[];
        workingOrders: WorkingOrderRecord[];
      };
    }
  | { type: 'risk'; payload: { riskPolicy: RiskPolicy; riskAudits: RiskDecisionAudit[] } }
  | { type: 'reconciliation'; payload: ReconciliationReport }
  | { type: 'health'; payload: SystemHealth }
  | {
      type: 'intelligence';
      payload: {
        marketIntelligence: Record<string, MarketIntelligenceReport>;
        correlations: CorrelationPair[];
      };
    }
  | {
      type: 'lifecycle';
      payload: {
        lifecycleStates: Record<string, PositionLifecycleState>;
        lifecycleEvents: LifecycleEventRecord[];
      };
    }
  | { type: 'ai_advisory'; payload: AiAdvisoryInsight }
  | { type: 'session_closed'; payload: { reason: string } };
