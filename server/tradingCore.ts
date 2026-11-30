import crypto from 'node:crypto';
import type WebSocket from 'ws';
import {
  CapitalApiError,
  CapitalRestClient,
  CapitalStreamClient,
} from './capitalClient.ts';
import { computeIndicatorSnapshot, evaluateStrategy } from './indicators.ts';
import {
  buildMarketIntelligenceReport,
  computeCrossAssetCorrelations,
} from './marketIntelligence.ts';
import {
  evaluateOrchestratorGate,
  runStrategyBacktest,
} from './strategyOrchestrator.ts';
import { evaluatePositionLifecycle } from './tradeLifecycle.ts';
import { generateAdvisoryIntelligence } from './aiIntelligence.ts';
import type {
  AccountPreferences,
  ActivityItem,
  AiAdvisoryInsight,
  BacktestSummary,
  BrokerAccount,
  BrokerEnvironment,
  BrokerSessionInfo,
  ChartResolution,
  ClientSentiment,
  CorrelationPair,
  LifecycleEventRecord,
  LiveQuote,
  MarketInstrument,
  MarketIntelligenceReport,
  MarketNode,
  OhlcCandle,
  OrderDirection,
  OrderLedgerRecord,
  PositionLifecycleState,
  PositionRecord,
  ReconciliationReport,
  RiskDecisionAudit,
  RiskPolicy,
  StrategyConfig,
  StrategyParameters,
  StrategySignalEvent,
  StrategyTemplateId,
  StreamBudgetState,
  SystemHealth,
  TransactionItem,
  WorkingOrderRecord,
  WorkingOrderType,
  WorkspaceSnapshot,
  WsServerEvent,
} from '../src/types/trading.ts';

const DEFAULT_MULTI_ASSET_EPICS = [
  'BTCUSD',
  'ETHUSD',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'GOLD',
  'OIL_CRUDE',
  'US100',
  'US500',
  'DE40',
];

const DEFAULT_STRATEGY_PARAMS: StrategyParameters = {
  fastPeriod: 9,
  slowPeriod: 21,
  rsiPeriod: 14,
  rsiOversold: 30,
  rsiOverbought: 70,
  atrPeriod: 14,
  breakoutLookback: 20,
  atrMultiplier: 1.5,
  macdSignalPeriod: 9,
  stopDistancePct: 0.75,
  takeProfitPct: 1.5,
};

function resolutionSeconds(res: ChartResolution): number {
  switch (res) {
    case 'MINUTE':
      return 60;
    case 'MINUTE_5':
      return 300;
    case 'MINUTE_15':
      return 900;
    case 'MINUTE_30':
      return 1800;
    case 'HOUR':
      return 3600;
    case 'HOUR_4':
      return 14400;
    case 'DAY':
      return 86400;
    case 'WEEK':
      return 604800;
  }
}

export class TradingSession {
  readonly sessionToken: string;
  readonly rest: CapitalRestClient;
  readonly stream: CapitalStreamClient;

  private info: BrokerSessionInfo;
  private pinnedEpics: string[] = [];
  private activeChartEpic: string | null = null;
  private activeChartResolution: ChartResolution = 'MINUTE_15';
  private subscribedEpics: string[] = [];

  private quotes = new Map<string, LiveQuote>();
  private instruments = new Map<string, MarketInstrument>();
  private candles = new Map<string, OhlcCandle[]>(); // key: `${epic}::${resolution}`
  private positions: PositionRecord[] = [];
  private workingOrders: WorkingOrderRecord[] = [];
  private orderLedger: OrderLedgerRecord[] = [];
  private strategies: StrategyConfig[] = [];
  private signals: StrategySignalEvent[] = [];
  private riskPolicy: RiskPolicy = {
    killSwitchActive: false,
    maxDailyLoss: 1000,
    maxGrossExposure: 50000,
    maxSingleOrderSize: 10,
    maxOpenPositions: 12,
    maxFeedStalenessMs: 15000,
    minSecondsBetweenStrategyOrders: 30,
    haltOnReconciliationMismatch: false,
    maxCorrelationExposure: 2,
    autoLifecycleManagement: true,
  };
  private riskAudits: RiskDecisionAudit[] = [];
  private reservedExposure = 0;
  private riskMutex: Promise<void> = Promise.resolve();
  private reconciliation: ReconciliationReport | null = null;

  private marketIntelligence = new Map<string, MarketIntelligenceReport>();
  private correlations: CorrelationPair[] = [];
  private lifecycleStates = new Map<string, PositionLifecycleState>();
  private lifecycleEvents: LifecycleEventRecord[] = [];
  private aiAdvisory: AiAdvisoryInsight | null = null;
  private lifecycleBusyDeals = new Set<string>();

  private wsClients = new Set<WebSocket>();
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private strategyTimer: NodeJS.Timeout | null = null;
  private lastRestOk = true;
  private destroyed = false;
  private readonly disableBackgroundTimers: boolean;

  constructor(
    sessionToken: string,
    rest: CapitalRestClient,
    auth: {
      environment: BrokerEnvironment;
      cst: string;
      securityToken: string;
      currentAccountId: string;
      clientId?: string;
      currencyIsoCode?: string;
      timezoneOffset?: number;
      accounts: BrokerAccount[];
    },
    preferences: AccountPreferences | null,
    serverTime?: string,
    restLatencyMs?: number,
    options?: { disableSocket?: boolean; disableBackgroundTimers?: boolean },
  ) {
    this.sessionToken = sessionToken;
    this.rest = rest;
    this.disableBackgroundTimers = Boolean(options?.disableBackgroundTimers);

    this.info = {
      connected: true,
      environment: auth.environment,
      currentAccountId: auth.currentAccountId,
      clientId: auth.clientId,
      currencyIsoCode: auth.currencyIsoCode,
      timezoneOffset: auth.timezoneOffset,
      accounts: auth.accounts,
      preferences,
      serverTime,
      restLatencyMs,
      wsConnected: false,
      lastKeepaliveAt: Date.now(),
    };

    this.stream = new CapitalStreamClient(
      auth.cst,
      auth.securityToken,
      {
        onStatusChange: (connected) => this.handleStreamStatusChange(connected),
        onQuote: (quote) => this.handleIncomingQuote(quote),
        onOhlc: (epic, resolution, candle) => this.handleIncomingOhlc(epic, resolution, candle),
      },
      { disableSocket: options?.disableSocket },
    );
  }

  handleStreamStatusChange(connected: boolean): void {
    this.info.wsConnected = connected;
    this.broadcast({ type: 'health', payload: this.getHealth() });
  }

  handleIncomingQuote(quote: LiveQuote): void {
    this.quotes.set(quote.epic, quote);
    this.updateInstrumentSnapshotFromQuote(quote);
    this.updateCurrentCandlesFromQuote(quote);
    this.broadcast({ type: 'quote', payload: quote });
  }

  handleIncomingOhlc(epic: string, resolution: ChartResolution, candle: OhlcCandle): void {
    this.upsertCandle(epic, resolution, candle);
    this.broadcast({ type: 'candle', payload: { epic, resolution, candle } });
  }

  private isLiveTradingAllowed(): boolean {
    return process.env.CAP_ALLOW_LIVE_TRADING === 'true';
  }

  async initialize(): Promise<void> {
    // 1. Sync initial positions & working orders without aborting authenticated session on transient errors
    await this.syncAccountPortfolio().catch(() => undefined);

    // 2. Discover multi-asset instruments from Capital.com
    let discovered: MarketInstrument[] = [];
    try {
      discovered = await this.rest.searchMarkets({ epics: DEFAULT_MULTI_ASSET_EPICS });
    } catch {
      discovered = [];
    }

    if (discovered.length === 0) {
      try {
        discovered = await this.rest.searchMarkets({ searchTerm: 'BTC' });
      } catch {
        discovered = [];
      }
    }

    if (discovered.length === 0) {
      try {
        discovered = await this.rest.searchMarkets({ searchTerm: 'EUR' });
      } catch {
        discovered = [];
      }
    }

    for (const inst of discovered) {
      this.instruments.set(inst.epic, inst);
      if (inst.bid !== undefined && inst.offer !== undefined) {
        this.quotes.set(inst.epic, {
          epic: inst.epic,
          bid: inst.bid,
          offer: inst.offer,
          spread: Math.max(0, inst.offer - inst.bid),
          spreadPct: inst.bid > 0 ? ((inst.offer - inst.bid) / inst.bid) * 100 : 0,
          timestamp: Date.now(),
          receivedAt: Date.now(),
          productType: inst.instrumentType,
        });
      }
    }

    const validEpics = discovered.map((m) => m.epic).filter(Boolean);
    const tradeableEpic = discovered.find((m) => m.marketStatus?.toUpperCase() === 'TRADEABLE')?.epic;
    const posEpics = this.positions.map((p) => p.epic).filter(Boolean);
    this.pinnedEpics = Array.from(new Set([...posEpics, ...validEpics])).slice(0, 25);
    this.activeChartEpic = tradeableEpic ?? this.pinnedEpics[0] ?? validEpics[0] ?? null;

    if (this.activeChartEpic) {
      try {
        const fullDetails = await this.rest.getMarketDetails(this.activeChartEpic);
        this.instruments.set(fullDetails.epic, fullDetails);
      } catch {
        // Use basic instrument snapshot
      }
      await this.loadHistoricalCandles(this.activeChartEpic, this.activeChartResolution, 250).catch(
        () => [],
      );
    }

    // Seed two ready-to-configure strategies (DISARMED by default per safety gate)
    const primaryEpic = this.activeChartEpic ?? 'BTCUSD';
    const secondaryEpic = this.pinnedEpics.find((e) => e !== primaryEpic) ?? primaryEpic;
    const primaryMinSize = this.instruments.get(primaryEpic)?.minDealSize ?? 0.1;
    const secondaryMinSize = this.instruments.get(secondaryEpic)?.minDealSize ?? 0.1;

    this.strategies = [
      {
        id: 'strat-ema-trend',
        name: 'EMA Adaptive Trend',
        template: 'EMA_CROSSOVER',
        epic: primaryEpic,
        resolution: 'MINUTE_15',
        orderSize: primaryMinSize,
        maxCapitalExposure: 15000,
        enabled: true,
        armed: false,
        version: 1,
        orchestratorStatus: 'ELIGIBLE',
        orchestratorReason: 'Awaiting live market regime evaluation',
        lastBacktest: null,
        parameters: { ...DEFAULT_STRATEGY_PARAMS, trailingStopAtrMult: 1.6, enableAutoLifecycle: true },
        lastIndicator: null,
        lastSignal: null,
        lastEvaluatedAt: null,
        lastOrderAt: null,
        ordersSubmittedCount: 0,
      },
      {
        id: 'strat-rsi-reversion',
        name: 'RSI Mean Reversion',
        template: 'RSI_MEAN_REVERSION',
        epic: secondaryEpic,
        resolution: 'MINUTE_5',
        orderSize: secondaryMinSize,
        maxCapitalExposure: 10000,
        enabled: false,
        armed: false,
        version: 1,
        orchestratorStatus: 'ELIGIBLE',
        orchestratorReason: 'Paused until enabled',
        lastBacktest: null,
        parameters: { ...DEFAULT_STRATEGY_PARAMS, rsiPeriod: 14, rsiOversold: 28, rsiOverbought: 72 },
        lastIndicator: null,
        lastSignal: null,
        lastEvaluatedAt: null,
        lastOrderAt: null,
        ordersSubmittedCount: 0,
      },
    ];

    // 3. Start WebSocket streaming and enforce 40-stream budget
    this.stream.connect();
    this.recomputeStreamSubscriptions();

    // 4. Record initial reconciliation from already-fetched portfolio state
    this.reconciliation = {
      checkedAt: Date.now(),
      brokerPositionCount: this.positions.length,
      brokerWorkingOrderCount: this.workingOrders.length,
      unresolvedOrdersCount: 0,
      discrepancies: [],
      inSync: true,
    };

    if (!this.disableBackgroundTimers) {
      // 5. Keepalive & periodic reconciliation (every 4 minutes < 10m Capital.com timeout)
      this.keepaliveTimer = setInterval(() => {
        void this.performKeepalive();
      }, 240_000);

      // 6. Autonomous engine loop (every 5 seconds evaluates market intelligence, strategies, and trade lifecycle)
      this.strategyTimer = setInterval(() => {
        void this.runAutonomousCycle();
      }, 5000);

      // Run initial evaluation immediately
      void this.runAutonomousCycle();
    }
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    if (this.strategyTimer) {
      clearInterval(this.strategyTimer);
      this.strategyTimer = null;
    }
    this.stream.close();
    this.broadcast({ type: 'session_closed', payload: { reason: 'Broker session disconnected' } });
    for (const client of this.wsClients) {
      try {
        client.close();
      } catch {
        // ignore
      }
    }
    this.wsClients.clear();
    await this.rest.closeSession();
  }

  attachClientWs(ws: WebSocket): void {
    this.wsClients.add(ws);
    const snap = this.getSnapshot();
    this.sendToClient(ws, { type: 'snapshot', payload: snap });

    ws.on('close', () => {
      this.wsClients.delete(ws);
    });
  }

  private sendToClient(ws: WebSocket, event: WsServerEvent) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(event));
    }
  }

  private broadcast(event: WsServerEvent) {
    const serialized = JSON.stringify(event);
    for (const ws of this.wsClients) {
      if (ws.readyState === 1) {
        ws.send(serialized);
      }
    }
  }

  private updateInstrumentSnapshotFromQuote(quote: LiveQuote) {
    const existing = this.instruments.get(quote.epic);
    if (existing) {
      existing.bid = quote.bid;
      existing.offer = quote.offer;
    }
  }

  private updateCurrentCandlesFromQuote(quote: LiveQuote) {
    const nowSec = Math.floor(quote.timestamp / 1000);
    for (const [key, series] of this.candles.entries()) {
      const [epic, resolution] = key.split('::') as [string, ChartResolution];
      if (epic !== quote.epic || series.length === 0) continue;
      const step = resolutionSeconds(resolution);
      const bucket = Math.floor(nowSec / step) * step;
      const last = series[series.length - 1];
      if (bucket === last.time) {
        last.high = Math.max(last.high, quote.bid);
        last.low = Math.min(last.low, quote.bid);
        last.close = quote.bid;
        this.broadcast({ type: 'candle', payload: { epic, resolution, candle: { ...last } } });
      } else if (bucket > last.time) {
        const nextCandle: OhlcCandle = {
          time: bucket,
          open: quote.bid,
          high: quote.bid,
          low: quote.bid,
          close: quote.bid,
          volume: 0,
        };
        series.push(nextCandle);
        if (series.length > 1000) series.shift();
        this.broadcast({ type: 'candle', payload: { epic, resolution, candle: nextCandle } });
      }
    }
  }

  private upsertCandle(epic: string, resolution: ChartResolution, candle: OhlcCandle) {
    const key = `${epic}::${resolution}`;
    const series = this.candles.get(key) ?? [];
    if (series.length > 0 && series[series.length - 1].time === candle.time) {
      series[series.length - 1] = candle;
    } else if (series.length === 0 || candle.time > series[series.length - 1].time) {
      series.push(candle);
      if (series.length > 1000) series.shift();
    }
    this.candles.set(key, series);
  }

  private recomputeStreamSubscriptions() {
    const priority: string[] = [];
    const pushUnique = (epic?: string | null) => {
      if (epic && !priority.includes(epic)) priority.push(epic);
    };

    // Priority 1: Active chart instrument
    pushUnique(this.activeChartEpic);
    // Priority 2: Armed / enabled strategy instruments
    for (const s of this.strategies) {
      if (s.armed || s.enabled) pushUnique(s.epic);
    }
    // Priority 3: Open position & working order instruments
    for (const p of this.positions) pushUnique(p.epic);
    for (const w of this.workingOrders) pushUnique(w.epic);
    // Priority 4: Pinned watchlist
    for (const e of this.pinnedEpics) pushUnique(e);

    const capped = priority.slice(0, 40);
    this.subscribedEpics = capped;
    this.stream.setQuoteSubscriptions(capped);

    const ohlcPairs: Array<{ epic: string; resolution: ChartResolution }> = [];
    if (this.activeChartEpic) {
      ohlcPairs.push({ epic: this.activeChartEpic, resolution: this.activeChartResolution });
    }
    for (const s of this.strategies) {
      if (s.enabled || s.armed) {
        ohlcPairs.push({ epic: s.epic, resolution: s.resolution });
      }
    }
    this.stream.setOhlcSubscriptions(ohlcPairs);
    this.broadcast({ type: 'health', payload: this.getHealth() });
  }

  private async performKeepalive() {
    if (this.destroyed) return;
    try {
      const latency = await this.rest.ping();
      this.info.restLatencyMs = latency;
      this.info.lastKeepaliveAt = Date.now();
      this.lastRestOk = true;
      await this.syncAccountPortfolio();
      await this.runReconciliation();
    } catch {
      this.lastRestOk = false;
      this.broadcast({ type: 'health', payload: this.getHealth() });
    }
  }

  async syncAccountPortfolio(): Promise<void> {
    const [accRes, posRes, woRes] = await Promise.allSettled([
      this.rest.getAccounts(),
      this.rest.getPositions(),
      this.rest.getWorkingOrders(),
    ]);
    if (accRes.status === 'fulfilled' && accRes.value.length > 0) {
      this.info.accounts = accRes.value;
    }
    if (posRes.status === 'fulfilled') {
      this.positions = posRes.value;
    }
    if (woRes.status === 'fulfilled') {
      this.workingOrders = woRes.value;
    }
    this.lastRestOk = accRes.status === 'fulfilled' || posRes.status === 'fulfilled';
    this.broadcast({
      type: 'orders',
      payload: {
        orderLedger: this.orderLedger,
        positions: this.positions,
        workingOrders: this.workingOrders,
      },
    });
  }

  async switchAccount(accountId: string): Promise<BrokerSessionInfo> {
    await this.rest.switchAccount(accountId);
    this.info.currentAccountId = accountId;
    const [accounts, preferences] = await Promise.all([
      this.rest.getAccounts(),
      this.rest.getAccountPreferences().catch(() => this.info.preferences),
    ]);
    this.info.accounts = accounts;
    this.info.preferences = preferences;
    await this.syncAccountPortfolio();
    // Capital.com documents that switching account interrupts WS stream -> reconnect cleanly
    this.stream.reconnect();
    await this.runReconciliation();
    return this.info;
  }

  async setActiveChart(epic: string, resolution: ChartResolution): Promise<{
    instrument: MarketInstrument;
    candles: OhlcCandle[];
    sentiment: ClientSentiment | null;
  }> {
    this.activeChartEpic = epic;
    this.activeChartResolution = resolution;
    if (!this.pinnedEpics.includes(epic)) {
      this.pinnedEpics = [epic, ...this.pinnedEpics].slice(0, 35);
    }

    const [instrument, candles, sentimentList] = await Promise.all([
      this.rest
        .getMarketDetails(epic)
        .then((inst) => {
          this.instruments.set(inst.epic, inst);
          if (inst.bid !== undefined && inst.offer !== undefined && !this.quotes.has(inst.epic)) {
            this.quotes.set(inst.epic, {
              epic: inst.epic,
              bid: inst.bid,
              offer: inst.offer,
              spread: Math.max(0, inst.offer - inst.bid),
              spreadPct: inst.bid > 0 ? ((inst.offer - inst.bid) / inst.bid) * 100 : 0,
              timestamp: Date.now(),
              receivedAt: Date.now(),
              productType: inst.instrumentType,
            });
          }
          return inst;
        })
        .catch(() => this.instruments.get(epic) ?? {
          epic,
          instrumentName: epic,
          instrumentType: 'CURRENCIES',
          marketStatus: 'UNKNOWN',
          stopLimitEligible: true,
          guaranteedStopAllowed: true,
          trailingStopAllowed: true,
          streamingPricesAvailable: true,
        }),
      this.loadHistoricalCandles(epic, resolution, 350).catch(() => [] as OhlcCandle[]),
      this.rest.getClientSentiment([epic]).catch(() => [] as ClientSentiment[]),
    ]);

    this.recomputeStreamSubscriptions();
    return {
      instrument,
      candles,
      sentiment: sentimentList[0] ?? null,
    };
  }

  async loadHistoricalCandles(
    epic: string,
    resolution: ChartResolution,
    max = 300,
  ): Promise<OhlcCandle[]> {
    const key = `${epic}::${resolution}`;
    const candles = await this.rest.getPrices(epic, resolution, max);
    this.candles.set(key, candles);
    return candles;
  }

  async pinEpic(epic: string, pinned: boolean): Promise<StreamBudgetState> {
    if (pinned) {
      if (!this.pinnedEpics.includes(epic)) {
        if (this.pinnedEpics.length >= 40) {
          throw new CapitalApiError('40-instrument live stream limit reached. Unpin an unused instrument first.', 400);
        }
        this.pinnedEpics.push(epic);
        if (!this.instruments.has(epic)) {
          try {
            const inst = await this.rest.getMarketDetails(epic);
            this.instruments.set(inst.epic, inst);
          } catch {
            // ignore
          }
        }
      }
    } else {
      this.pinnedEpics = this.pinnedEpics.filter((e) => e !== epic);
    }
    this.recomputeStreamSubscriptions();
    return this.getStreamBudget();
  }

  async searchMarkets(searchTerm?: string): Promise<MarketInstrument[]> {
    const list = await this.rest.searchMarkets({ searchTerm });
    for (const inst of list) {
      if (!this.instruments.has(inst.epic)) {
        this.instruments.set(inst.epic, inst);
      }
    }
    return list;
  }

  async getMarketNavigation(nodeId?: string): Promise<{ nodes: MarketNode[]; markets: MarketInstrument[] }> {
    const res = await this.rest.getMarketNavigation(nodeId);
    for (const inst of res.markets) {
      if (!this.instruments.has(inst.epic)) {
        this.instruments.set(inst.epic, inst);
      }
    }
    return res;
  }

  async getMarketDetails(epic: string): Promise<MarketInstrument> {
    const inst = await this.rest.getMarketDetails(epic);
    this.instruments.set(inst.epic, inst);
    return inst;
  }

  async getClientSentiment(epic: string): Promise<ClientSentiment | null> {
    const list = await this.rest.getClientSentiment([epic]);
    return list[0] ?? null;
  }

  async getActivityHistory(): Promise<ActivityItem[]> {
    return this.rest.getActivityHistory();
  }

  async getTransactionHistory(): Promise<TransactionItem[]> {
    return this.rest.getTransactionHistory();
  }

  // =========================================================================
  // CENTRAL RISK ENGINE & ATOMIC EXECUTION GATEWAY
  // =========================================================================

  private withRiskLock<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.riskMutex.then(fn, fn);
    this.riskMutex = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private getActiveAccount(): BrokerAccount | undefined {
    return (
      this.info.accounts.find((a) => a.accountId === this.info.currentAccountId) ??
      this.info.accounts[0]
    );
  }

  private estimateOrderNotional(epic: string, size: number, levelOverride?: number): number {
    const quote = this.quotes.get(epic);
    const inst = this.instruments.get(epic);
    const price = levelOverride ?? quote?.offer ?? quote?.bid ?? inst?.offer ?? inst?.bid ?? 0;
    const lotSize = inst?.lotSize ?? 1;
    return Math.abs(size * price * lotSize);
  }

  private computeCurrentGrossExposure(): number {
    let total = 0;
    for (const p of this.positions) {
      const lotSize = this.instruments.get(p.epic)?.lotSize ?? 1;
      const price = p.bid ?? p.offer ?? p.level;
      total += Math.abs(p.size * price * lotSize);
    }
    return total;
  }

  async submitManualMarketOrder(input: {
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
    return this.executeThroughRiskAndOms({
      source: 'MANUAL',
      epic: input.epic,
      orderKind: 'MARKET',
      direction: input.direction,
      size: input.size,
      stopLevel: input.stopLevel,
      profitLevel: input.profitLevel,
      guaranteedStop: input.guaranteedStop,
      trailingStop: input.trailingStop,
      stopDistance: input.stopDistance,
      idempotencyKey: input.idempotencyKey,
    });
  }

  async submitWorkingOrder(input: {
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
    return this.executeThroughRiskAndOms({
      source: 'MANUAL',
      epic: input.epic,
      orderKind: input.type,
      direction: input.direction,
      size: input.size,
      requestedLevel: input.level,
      stopLevel: input.stopLevel,
      profitLevel: input.profitLevel,
      guaranteedStop: input.guaranteedStop,
      idempotencyKey: input.idempotencyKey,
    });
  }

  private recomputeReservedExposure(): void {
    let total = 0;
    for (const o of this.orderLedger) {
      if (
        o.state === 'APPROVED' ||
        o.state === 'SUBMITTED' ||
        o.state === 'PENDING_CONFIRMATION' ||
        o.state === 'UNRESOLVED'
      ) {
        total += o.reservedExposure ?? 0;
      }
    }
    this.reservedExposure = total;
  }

  private async executeThroughRiskAndOms(req: {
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
    guaranteedStop?: boolean;
    trailingStop?: boolean;
    stopDistance?: number;
    idempotencyKey?: string;
  }): Promise<OrderLedgerRecord> {
    const idempotencyKey = req.idempotencyKey ?? crypto.randomUUID();

    // Ensure instrument metadata is loaded for dealing rules validation
    if (!this.instruments.has(req.epic)) {
      try {
        const inst = await this.rest.getMarketDetails(req.epic);
        this.instruments.set(inst.epic, inst);
      } catch {
        // Proceed to risk check which will catch missing metadata
      }
    }

    let orderRecord!: OrderLedgerRecord;

    // Atomic idempotency check + Central Risk Engine evaluation + exposure reservation
    const lockResult = await this.withRiskLock(async () => {
      const existing = this.orderLedger.find((o) => o.idempotencyKey === idempotencyKey);
      if (existing) {
        return { duplicate: existing, approved: false };
      }

      const now = Date.now();
      const internalOrderId = `ORD-${now}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      orderRecord = {
        internalOrderId,
        idempotencyKey,
        source: req.source,
        action: 'OPEN',
        strategyId: req.strategyId,
        strategyName: req.strategyName,
        epic: req.epic,
        orderKind: req.orderKind,
        direction: req.direction,
        size: req.size,
        requestedLevel: req.requestedLevel,
        stopLevel: req.stopLevel,
        profitLevel: req.profitLevel,
        state: 'PENDING_RISK',
        reservedExposure: 0,
        createdAt: now,
        updatedAt: now,
      };
      this.orderLedger.unshift(orderRecord);
      if (this.orderLedger.length > 200) this.orderLedger.pop();

      const reasons: string[] = [];
      const inst = this.instruments.get(req.epic);
      const quote = this.quotes.get(req.epic);
      const account = this.getActiveAccount();

      if (this.info.environment === 'live' && !this.isLiveTradingAllowed()) {
        reasons.push(
          'LIVE order routing is prohibited by server safety policy (CAP_ALLOW_LIVE_TRADING is not enabled)',
        );
      }
      if (this.riskPolicy.killSwitchActive) {
        reasons.push('Global Kill Switch is ACTIVE');
      }
      if (!this.lastRestOk) {
        reasons.push('Broker REST connectivity degraded');
      }
      if (this.riskPolicy.haltOnReconciliationMismatch && this.reconciliation && !this.reconciliation.inSync) {
        reasons.push('Reconciliation mismatch active');
      }
      if (!inst) {
        reasons.push(`Instrument metadata unavailable for ${req.epic}`);
      } else if (inst.marketStatus && inst.marketStatus.toUpperCase() !== 'TRADEABLE') {
        reasons.push(`Instrument ${req.epic} market status is ${inst.marketStatus} (not TRADEABLE)`);
      }

      if (!Number.isFinite(req.size) || req.size <= 0) {
        reasons.push('Order size must be positive');
      }
      if (req.size > this.riskPolicy.maxSingleOrderSize) {
        reasons.push(`Order size ${req.size} exceeds max single order limit (${this.riskPolicy.maxSingleOrderSize})`);
      }
      if (inst?.minDealSize !== undefined && req.size < inst.minDealSize) {
        reasons.push(`Order size ${req.size} is below Capital.com minimum (${inst.minDealSize})`);
      }
      if (inst?.maxDealSize !== undefined && req.size > inst.maxDealSize) {
        reasons.push(`Order size ${req.size} exceeds Capital.com maximum (${inst.maxDealSize})`);
      }

      if (req.orderKind !== 'MARKET') {
        if (req.requestedLevel === undefined || !Number.isFinite(req.requestedLevel) || req.requestedLevel <= 0) {
          reasons.push(`Working order (${req.orderKind}) requires a positive finite trigger level`);
        }
      }

      if (req.stopLevel !== undefined && (!Number.isFinite(req.stopLevel) || req.stopLevel <= 0)) {
        reasons.push('Stop-loss level must be a positive finite number');
      }
      if (req.profitLevel !== undefined && (!Number.isFinite(req.profitLevel) || req.profitLevel <= 0)) {
        reasons.push('Take-profit level must be a positive finite number');
      }

      if (inst && !inst.stopLimitEligible && (req.stopLevel !== undefined || req.profitLevel !== undefined)) {
        reasons.push('Stop-loss / take-profit not supported on this Capital.com instrument type');
      }

      if (this.positions.length >= this.riskPolicy.maxOpenPositions && req.orderKind === 'MARKET') {
        reasons.push(`Open positions (${this.positions.length}) at max limit (${this.riskPolicy.maxOpenPositions})`);
      }

      if (!this.info.wsConnected) {
        reasons.push('Capital.com WebSocket market data stream is disconnected');
      }
      if (
        !quote ||
        !Number.isFinite(quote.bid) ||
        !Number.isFinite(quote.offer) ||
        quote.bid <= 0 ||
        quote.offer <= 0
      ) {
        reasons.push(`No live market quote available for ${req.epic}`);
      } else if (now - quote.receivedAt > this.riskPolicy.maxFeedStalenessMs) {
        reasons.push(
          `Market quote for ${req.epic} is stale (${Math.round((now - quote.receivedAt) / 1000)}s old > ${Math.round(this.riskPolicy.maxFeedStalenessMs / 1000)}s limit)`,
        );
      }

      const refPrice =
        req.requestedLevel ??
        (req.direction === 'BUY' ? quote?.offer ?? inst?.offer : quote?.bid ?? inst?.bid);
      if (refPrice !== undefined && Number.isFinite(refPrice)) {
        if (req.stopLevel !== undefined && Number.isFinite(req.stopLevel)) {
          if (req.direction === 'BUY' && req.stopLevel >= refPrice) {
            reasons.push(`BUY stop-loss (${req.stopLevel}) must be below entry price (${refPrice})`);
          }
          if (req.direction === 'SELL' && req.stopLevel <= refPrice) {
            reasons.push(`SELL stop-loss (${req.stopLevel}) must be above entry price (${refPrice})`);
          }
        }
        if (req.profitLevel !== undefined && Number.isFinite(req.profitLevel)) {
          if (req.direction === 'BUY' && req.profitLevel <= refPrice) {
            reasons.push(`BUY take-profit (${req.profitLevel}) must be above entry price (${refPrice})`);
          }
          if (req.direction === 'SELL' && req.profitLevel >= refPrice) {
            reasons.push(`SELL take-profit (${req.profitLevel}) must be below entry price (${refPrice})`);
          }
        }
      }

      if (account && account.balance.profitLoss < -Math.abs(this.riskPolicy.maxDailyLoss)) {
        reasons.push(`Account floating loss (${account.balance.profitLoss.toFixed(2)}) breached max daily loss limit`);
      }

      const estimatedExposure = this.estimateOrderNotional(req.epic, req.size, req.requestedLevel);
      const projectedExposure = this.computeCurrentGrossExposure() + this.reservedExposure + estimatedExposure;
      if (estimatedExposure > 0 && projectedExposure > this.riskPolicy.maxGrossExposure) {
        reasons.push(
          `Projected gross exposure (${projectedExposure.toFixed(0)}) exceeds limit (${this.riskPolicy.maxGrossExposure})`,
        );
      }

      if (req.source === 'STRATEGY' && req.strategyId) {
        const strat = this.strategies.find((s) => s.id === req.strategyId);
        if (!strat || !strat.armed) {
          reasons.push('Strategy is not armed for execution');
        } else {
          if (
            strat.lastOrderAt &&
            now - strat.lastOrderAt < this.riskPolicy.minSecondsBetweenStrategyOrders * 1000
          ) {
            reasons.push(`Strategy cooldown active (${this.riskPolicy.minSecondsBetweenStrategyOrders}s)`);
          }
          if (estimatedExposure > strat.maxCapitalExposure) {
            reasons.push(`Order exposure (${estimatedExposure.toFixed(0)}) exceeds strategy cap (${strat.maxCapitalExposure})`);
          }
        }
      }

      const isApproved = reasons.length === 0;
      const audit: RiskDecisionAudit = {
        id: `RSK-${now}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        timestamp: now,
        internalOrderId,
        source: req.source,
        strategyId: req.strategyId,
        epic: req.epic,
        direction: req.direction,
        size: req.size,
        approved: isApproved,
        reasons: isApproved ? ['All pre-trade risk limits satisfied'] : reasons,
        estimatedExposure,
      };
      this.riskAudits.unshift(audit);
      if (this.riskAudits.length > 200) this.riskAudits.pop();

      if (!isApproved) {
        orderRecord.state = 'REJECTED';
        orderRecord.reason = reasons.join('; ');
        orderRecord.updatedAt = Date.now();
        return { duplicate: null, approved: false };
      }

      orderRecord.reservedExposure = estimatedExposure;
      orderRecord.state = 'APPROVED';
      orderRecord.updatedAt = Date.now();
      this.recomputeReservedExposure();
      return { duplicate: null, approved: true };
    });

    if (lockResult.duplicate) {
      return lockResult.duplicate;
    }

    this.broadcast({ type: 'risk', payload: { riskPolicy: this.riskPolicy, riskAudits: this.riskAudits } });

    if (!lockResult.approved) {
      this.broadcast({
        type: 'orders',
        payload: {
          orderLedger: this.orderLedger,
          positions: this.positions,
          workingOrders: this.workingOrders,
        },
      });
      return orderRecord;
    }

    try {
      orderRecord.state = 'SUBMITTED';
      orderRecord.updatedAt = Date.now();

      let dealReference = '';
      if (req.orderKind === 'MARKET') {
        const res = await this.rest.openPosition({
          epic: req.epic,
          direction: req.direction,
          size: req.size,
          stopLevel: req.stopLevel,
          profitLevel: req.profitLevel,
          guaranteedStop: req.guaranteedStop,
          trailingStop: req.trailingStop,
          stopDistance: req.stopDistance,
        });
        dealReference = res.dealReference;
      } else {
        const res = await this.rest.createWorkingOrder({
          epic: req.epic,
          direction: req.direction,
          size: req.size,
          level: req.requestedLevel!,
          type: req.orderKind,
          stopLevel: req.stopLevel,
          profitLevel: req.profitLevel,
          guaranteedStop: req.guaranteedStop,
        });
        dealReference = res.dealReference;
      }

      orderRecord.dealReference = dealReference;
      orderRecord.state = 'PENDING_CONFIRMATION';
      orderRecord.updatedAt = Date.now();

      // Mandatory Capital.com deal confirmation step
      const confirm = await this.rest.confirmDeal(dealReference);
      orderRecord.dealId = confirm.dealId || confirm.affectedDeals?.[0]?.dealId;

      if (confirm.dealStatus === 'ACCEPTED') {
        orderRecord.state = 'CONFIRMED';
        orderRecord.reservedExposure = 0;
        orderRecord.reason = 'Deal confirmed by Capital.com';
      } else {
        orderRecord.state = 'BROKER_REJECTED';
        orderRecord.reservedExposure = 0;
        orderRecord.reason = confirm.reason ?? `Broker deal status: ${confirm.dealStatus}`;
      }
      orderRecord.updatedAt = Date.now();
    } catch (err) {
      if (err instanceof CapitalApiError && err.status >= 400 && err.status < 500 && err.status !== 408) {
        // Definitive 4xx broker rejection (not timeout / 5xx)
        orderRecord.state = 'BROKER_REJECTED';
        orderRecord.reservedExposure = 0;
        orderRecord.reason = err.message;
      } else {
        // Timeout, 5xx, or lost confirmation -> DO NOT blindly retry & retain risk reservation
        orderRecord.state = 'UNRESOLVED';
        orderRecord.reason =
          err instanceof Error
            ? `Submission outcome uncertain (${err.message}); awaiting reconciliation`
            : 'Submission outcome uncertain; awaiting reconciliation';
      }
      orderRecord.updatedAt = Date.now();
    } finally {
      this.recomputeReservedExposure();
      await this.syncAccountPortfolio().catch(() => undefined);
      await this.runReconciliation().catch(() => undefined);
    }

    return orderRecord;
  }

  private assertLiveMutationAllowed(): void {
    if (this.info.environment === 'live' && !this.isLiveTradingAllowed()) {
      throw new CapitalApiError(
        'LIVE account mutations are disabled by server safety policy (CAP_ALLOW_LIVE_TRADING is not enabled)',
        403,
        'LIVE_TRADING_PROHIBITED',
      );
    }
  }

  private recordMaintenanceOrder(params: {
    action: 'CLOSE' | 'MODIFY' | 'CANCEL';
    source?: 'MANUAL' | 'STRATEGY' | 'LIFECYCLE';
    epic: string;
    orderKind: 'MARKET' | 'LIMIT' | 'STOP';
    direction: OrderDirection;
    size: number;
    dealId: string;
    reason?: string;
  }): OrderLedgerRecord {
    const now = Date.now();
    const record: OrderLedgerRecord = {
      internalOrderId: `ORD-${now}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: crypto.randomUUID(),
      source: params.source ?? 'MANUAL',
      action: params.action,
      epic: params.epic,
      orderKind: params.orderKind,
      direction: params.direction,
      size: params.size,
      dealId: params.dealId,
      state: 'SUBMITTED',
      reason: params.reason,
      createdAt: now,
      updatedAt: now,
    };
    this.orderLedger.unshift(record);
    if (this.orderLedger.length > 200) this.orderLedger.pop();
    return record;
  }

  async modifyPosition(
    dealId: string,
    updates: { stopLevel?: number | null; profitLevel?: number | null; guaranteedStop?: boolean; trailingStop?: boolean },
  ): Promise<{ dealReference: string; status: string }> {
    this.assertLiveMutationAllowed();
    const pos = this.positions.find((p) => p.dealId === dealId);
    const ledger = this.recordMaintenanceOrder({
      action: 'MODIFY',
      epic: pos?.epic ?? dealId,
      orderKind: 'MARKET',
      direction: pos?.direction ?? 'BUY',
      size: pos?.size ?? 0,
      dealId,
    });
    try {
      const res = await this.rest.modifyPosition(dealId, updates);
      ledger.dealReference = res.dealReference;
      ledger.state = 'PENDING_CONFIRMATION';
      const confirm = await this.rest.confirmDeal(res.dealReference);
      ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
      ledger.reason = confirm.dealStatus === 'ACCEPTED' ? 'Position SL/TP updated on Capital.com' : confirm.reason ?? confirm.dealStatus;
      ledger.updatedAt = Date.now();
      await this.runReconciliation();
      return { dealReference: res.dealReference, status: confirm.dealStatus };
    } catch (err) {
      ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
      ledger.reason = err instanceof Error ? err.message : 'Modify failed';
      ledger.updatedAt = Date.now();
      await this.runReconciliation().catch(() => undefined);
      throw err;
    }
  }

  async closePosition(dealId: string): Promise<{ dealReference: string; status: string }> {
    this.assertLiveMutationAllowed();
    const pos = this.positions.find((p) => p.dealId === dealId);
    const ledger = this.recordMaintenanceOrder({
      action: 'CLOSE',
      epic: pos?.epic ?? dealId,
      orderKind: 'MARKET',
      direction: pos?.direction === 'BUY' ? 'SELL' : 'BUY',
      size: pos?.size ?? 0,
      dealId,
    });
    try {
      const res = await this.rest.closePosition(dealId);
      ledger.dealReference = res.dealReference;
      ledger.state = 'PENDING_CONFIRMATION';
      const confirm = await this.rest.confirmDeal(res.dealReference);
      ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
      ledger.reason = confirm.dealStatus === 'ACCEPTED' ? 'Position closed on Capital.com' : confirm.reason ?? confirm.dealStatus;
      ledger.updatedAt = Date.now();
      await this.runReconciliation();
      return { dealReference: res.dealReference, status: confirm.dealStatus };
    } catch (err) {
      ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
      ledger.reason = err instanceof Error ? err.message : 'Position close failed';
      ledger.updatedAt = Date.now();
      await this.runReconciliation().catch(() => undefined);
      throw err;
    }
  }

  async modifyWorkingOrder(
    dealId: string,
    updates: { level?: number; stopLevel?: number | null; profitLevel?: number | null },
  ): Promise<{ dealReference: string; status: string }> {
    this.assertLiveMutationAllowed();
    const wo = this.workingOrders.find((w) => w.dealId === dealId);
    const ledger = this.recordMaintenanceOrder({
      action: 'MODIFY',
      epic: wo?.epic ?? dealId,
      orderKind: wo?.type ?? 'LIMIT',
      direction: wo?.direction ?? 'BUY',
      size: wo?.orderSize ?? 0,
      dealId,
    });
    try {
      const res = await this.rest.modifyWorkingOrder(dealId, updates);
      ledger.dealReference = res.dealReference;
      ledger.state = 'PENDING_CONFIRMATION';
      const confirm = await this.rest.confirmDeal(res.dealReference);
      ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
      ledger.reason = confirm.dealStatus === 'ACCEPTED' ? 'Working order modified on Capital.com' : confirm.reason ?? confirm.dealStatus;
      ledger.updatedAt = Date.now();
      await this.runReconciliation();
      return { dealReference: res.dealReference, status: confirm.dealStatus };
    } catch (err) {
      ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
      ledger.reason = err instanceof Error ? err.message : 'Working order modification failed';
      ledger.updatedAt = Date.now();
      await this.runReconciliation().catch(() => undefined);
      throw err;
    }
  }

  async cancelWorkingOrder(dealId: string): Promise<{ dealReference: string; status: string }> {
    this.assertLiveMutationAllowed();
    const wo = this.workingOrders.find((w) => w.dealId === dealId);
    const ledger = this.recordMaintenanceOrder({
      action: 'CANCEL',
      epic: wo?.epic ?? dealId,
      orderKind: wo?.type ?? 'LIMIT',
      direction: wo?.direction ?? 'BUY',
      size: wo?.orderSize ?? 0,
      dealId,
    });
    try {
      const res = await this.rest.cancelWorkingOrder(dealId);
      ledger.dealReference = res.dealReference;
      ledger.state = 'PENDING_CONFIRMATION';
      const confirm = await this.rest.confirmDeal(res.dealReference);
      ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
      ledger.reason = confirm.dealStatus === 'ACCEPTED' ? 'Working order cancelled on Capital.com' : confirm.reason ?? confirm.dealStatus;
      ledger.updatedAt = Date.now();
      await this.runReconciliation();
      return { dealReference: res.dealReference, status: confirm.dealStatus };
    } catch (err) {
      ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
      ledger.reason = err instanceof Error ? err.message : 'Working order cancellation failed';
      ledger.updatedAt = Date.now();
      await this.runReconciliation().catch(() => undefined);
      throw err;
    }
  }

  // =========================================================================
  // STRATEGY STUDIO & QUANTITATIVE RUNTIME
  // =========================================================================

  createStrategy(input: {
    name: string;
    template: StrategyTemplateId;
    epic: string;
    resolution: ChartResolution;
    orderSize: number;
    maxCapitalExposure: number;
    parameters?: Partial<StrategyParameters>;
  }): StrategyConfig {
    const strat: StrategyConfig = {
      id: `strat-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      name: input.name.trim(),
      template: input.template,
      epic: input.epic,
      resolution: input.resolution,
      orderSize: input.orderSize,
      maxCapitalExposure: input.maxCapitalExposure,
      enabled: true,
      armed: false, // Always starts disarmed
      version: 1,
      orchestratorStatus: 'ELIGIBLE',
      orchestratorReason: 'Initialized and evaluating live candles',
      lastBacktest: null,
      parameters: { ...DEFAULT_STRATEGY_PARAMS, ...(input.parameters ?? {}) },
      lastIndicator: null,
      lastSignal: null,
      lastEvaluatedAt: null,
      lastOrderAt: null,
      ordersSubmittedCount: 0,
    };

    this.strategies.unshift(strat);
    this.recomputeStreamSubscriptions();
    void this.evaluateSingleStrategy(strat);
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    return strat;
  }

  updateStrategy(
    id: string,
    updates: Partial<Pick<StrategyConfig, 'name' | 'epic' | 'resolution' | 'orderSize' | 'maxCapitalExposure' | 'enabled' | 'parameters'>>,
  ): StrategyConfig {
    const strat = this.strategies.find((s) => s.id === id);
    if (!strat) throw new CapitalApiError('Strategy not found', 404);

    if (updates.name !== undefined) strat.name = updates.name.trim();
    if (updates.epic !== undefined) strat.epic = updates.epic;
    if (updates.resolution !== undefined) strat.resolution = updates.resolution;
    if (updates.orderSize !== undefined) strat.orderSize = updates.orderSize;
    if (updates.maxCapitalExposure !== undefined) strat.maxCapitalExposure = updates.maxCapitalExposure;
    if (updates.enabled !== undefined) {
      strat.enabled = updates.enabled;
      if (!updates.enabled) strat.armed = false;
    }
    if (updates.parameters) {
      strat.parameters = { ...strat.parameters, ...updates.parameters };
    }
    strat.version = (strat.version ?? 1) + 1;

    this.recomputeStreamSubscriptions();
    void this.evaluateSingleStrategy(strat);
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    return strat;
  }

  setStrategyArmed(id: string, armed: boolean): StrategyConfig {
    const strat = this.strategies.find((s) => s.id === id);
    if (!strat) throw new CapitalApiError('Strategy not found', 404);
    if (armed && this.info.environment === 'live' && !this.isLiveTradingAllowed()) {
      throw new CapitalApiError(
        'Cannot arm strategy in LIVE environment while CAP_ALLOW_LIVE_TRADING is disabled',
        403,
      );
    }
    if (armed && this.riskPolicy.killSwitchActive) {
      throw new CapitalApiError('Cannot arm strategy while Global Kill Switch is active', 400);
    }
    if (armed) {
      strat.enabled = true;
    }
    strat.armed = armed;
    this.recomputeStreamSubscriptions();
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    return strat;
  }

  deleteStrategy(id: string): void {
    this.strategies = this.strategies.filter((s) => s.id !== id);
    this.recomputeStreamSubscriptions();
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
  }

  async backtestStrategy(id: string): Promise<BacktestSummary> {
    const strat = this.strategies.find((s) => s.id === id);
    if (!strat) throw new CapitalApiError('Strategy not found', 404);
    const candles = await this.loadHistoricalCandles(strat.epic, strat.resolution, 350);
    const summary = runStrategyBacktest(strat, candles);
    strat.lastBacktest = summary;
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    return summary;
  }

  async computeIntelligenceForEpic(
    epic: string,
    resolution: ChartResolution = this.activeChartResolution,
  ): Promise<MarketIntelligenceReport | null> {
    const key = `${epic}::${resolution}`;
    let series = this.candles.get(key);
    if (!series || series.length < 40) {
      series = await this.loadHistoricalCandles(epic, resolution, 250).catch(() => [] as OhlcCandle[]);
    }
    if (!series || series.length < 30) return null;

    const multiTf: Array<{ resolution: ChartResolution; candles: OhlcCandle[] }> = [];
    const htfRes: ChartResolution = resolution === 'HOUR' || resolution === 'HOUR_4' || resolution === 'DAY' ? 'HOUR_4' : 'HOUR';
    const htfKey = `${epic}::${htfRes}`;
    let htfSeries = this.candles.get(htfKey);
    if (!htfSeries || htfSeries.length < 30) {
      htfSeries = await this.loadHistoricalCandles(epic, htfRes, 120).catch(() => [] as OhlcCandle[]);
    }
    multiTf.push({ resolution, candles: series });
    if (htfSeries && htfSeries.length >= 30 && htfRes !== resolution) {
      multiTf.push({ resolution: htfRes, candles: htfSeries });
    }

    const sentimentList = await this.rest.getClientSentiment([epic]).catch(() => [] as ClientSentiment[]);
    const report = buildMarketIntelligenceReport({
      epic,
      resolution,
      candles: series,
      candlesByResolution: multiTf,
      quote: this.quotes.get(epic),
      instrument: this.instruments.get(epic),
      sentiment: sentimentList[0] ?? null,
    });
    if (report) {
      this.marketIntelligence.set(epic, report);
      const activeEpics = Array.from(
        new Set([
          ...(this.activeChartEpic ? [this.activeChartEpic] : []),
          ...this.strategies.map((s) => s.epic),
          ...this.positions.map((p) => p.epic),
        ]),
      );
      this.correlations = computeCrossAssetCorrelations(this.candles, activeEpics, resolution);
      this.broadcast({
        type: 'intelligence',
        payload: {
          marketIntelligence: Object.fromEntries(this.marketIntelligence.entries()),
          correlations: this.correlations,
        },
      });
    }
    return report;
  }

  private async runAutonomousCycle(): Promise<void> {
    if (this.destroyed) return;
    try {
      const priorityEpics = Array.from(
        new Set([
          ...(this.activeChartEpic ? [this.activeChartEpic] : []),
          ...this.positions.map((p) => p.epic),
          ...this.strategies.filter((s) => s.enabled).map((s) => s.epic),
        ]),
      ).slice(0, 6);

      for (const epic of priorityEpics) {
        const res = epic === this.activeChartEpic ? this.activeChartResolution : 'MINUTE_15';
        await this.computeIntelligenceForEpic(epic, res).catch(() => null);
      }

      await this.evaluateActiveStrategies();
      await this.evaluateOpenPositionsLifecycle();
    } catch {
      // Resilient background loop
    }
  }

  private async evaluateActiveStrategies(): Promise<void> {
    if (this.destroyed) return;
    for (const strat of this.strategies) {
      if (!strat.enabled) continue;
      await this.evaluateSingleStrategy(strat);
    }
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
  }

  private async evaluateSingleStrategy(strat: StrategyConfig): Promise<void> {
    try {
      const key = `${strat.epic}::${strat.resolution}`;
      let series = this.candles.get(key);
      if (!series || series.length < 40) {
        series = await this.loadHistoricalCandles(strat.epic, strat.resolution, 200);
      }
      if (!series || series.length === 0) return;

      const intel = this.marketIntelligence.get(strat.epic) ?? null;
      const evaluation = evaluateStrategy(strat, series, intel?.multiTimeframe);
      strat.lastEvaluatedAt = Date.now();
      if (!evaluation) {
        strat.lastIndicator = computeIndicatorSnapshot(series, strat.parameters);
        return;
      }

      strat.lastIndicator = evaluation.indicators;
      const orchDecision = evaluateOrchestratorGate({
        strategy: strat,
        proposedDirection: evaluation.direction,
        allStrategies: this.strategies,
        positions: this.positions,
        intelligence: intel,
        correlations: this.correlations,
        riskPolicy: this.riskPolicy,
      });
      strat.orchestratorStatus = orchDecision.status;
      strat.orchestratorReason = orchDecision.reason;

      const signalEvent: StrategySignalEvent = {
        id: `SIG-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        strategyId: strat.id,
        strategyName: strat.name,
        epic: strat.epic,
        direction: evaluation.direction,
        reason: orchDecision.allowExecution
          ? evaluation.reason
          : `${evaluation.reason} [Orchestrator: ${orchDecision.reason}]`,
        price: evaluation.indicators.lastPrice,
        timestamp: Date.now(),
        routedToRisk: false,
      };

      const isNewActionableSignal =
        evaluation.direction !== 'HOLD' &&
        (!strat.lastSignal ||
          strat.lastSignal.direction !== evaluation.direction ||
          Date.now() - strat.lastSignal.timestamp > resolutionSeconds(strat.resolution) * 1000);

      strat.lastSignal = signalEvent;

      if (evaluation.direction !== 'HOLD' && isNewActionableSignal) {
        const orderDirection: OrderDirection = evaluation.direction;
        if (strat.armed && orchDecision.allowExecution && !this.riskPolicy.killSwitchActive) {
          signalEvent.routedToRisk = true;
          const inst = this.instruments.get(strat.epic);
          const stopDist = evaluation.indicators.lastPrice * (strat.parameters.stopDistancePct / 100);
          const tpDist = evaluation.indicators.lastPrice * (strat.parameters.takeProfitPct / 100);
          const canAttachSlTp = inst ? inst.stopLimitEligible : true;

          const stopLevel = canAttachSlTp
            ? orderDirection === 'BUY'
              ? Number((evaluation.indicators.lastPrice - stopDist).toFixed(5))
              : Number((evaluation.indicators.lastPrice + stopDist).toFixed(5))
            : undefined;
          const profitLevel = canAttachSlTp
            ? orderDirection === 'BUY'
              ? Number((evaluation.indicators.lastPrice + tpDist).toFixed(5))
              : Number((evaluation.indicators.lastPrice - tpDist).toFixed(5))
            : undefined;

          const ord = await this.executeThroughRiskAndOms({
            source: 'STRATEGY',
            strategyId: strat.id,
            strategyName: strat.name,
            epic: strat.epic,
            orderKind: 'MARKET',
            direction: orderDirection,
            size: strat.orderSize,
            stopLevel,
            profitLevel,
          });
          signalEvent.orderId = ord.internalOrderId;
          strat.lastOrderAt = Date.now();
          if (ord.state === 'CONFIRMED') {
            strat.ordersSubmittedCount += 1;
          }
        }
        this.signals.unshift(signalEvent);
        if (this.signals.length > 120) this.signals.pop();
      }
    } catch {
      // Skip strategy evaluation cycle if broker candle fetch momentarily failed
    }
  }

  private appendLifecycleEvent(evt: Omit<LifecycleEventRecord, 'eventId' | 'timestamp'>): LifecycleEventRecord {
    const full: LifecycleEventRecord = {
      eventId: `LCE-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      timestamp: Date.now(),
      ...evt,
    };
    this.lifecycleEvents.unshift(full);
    if (this.lifecycleEvents.length > 200) this.lifecycleEvents.pop();
    return full;
  }

  setPositionLifecycleConfig(
    dealId: string,
    updates: { autoManaged?: boolean; trailingMode?: 'ATR_DYNAMIC' | 'STRUCTURE' | 'OFF' },
  ): PositionLifecycleState {
    const pos = this.positions.find((p) => p.dealId === dealId);
    if (!pos) throw new CapitalApiError('Open position not found', 404);
    const prev = this.lifecycleStates.get(dealId);
    const next: PositionLifecycleState = {
      dealId,
      epic: pos.epic,
      autoManaged: updates.autoManaged ?? prev?.autoManaged ?? Boolean(this.riskPolicy.autoLifecycleManagement ?? true),
      stage: prev?.stage ?? 'PROTECT',
      trailingMode: updates.trailingMode ?? prev?.trailingMode ?? 'ATR_DYNAMIC',
      healthScore: prev?.healthScore ?? 75,
      thesisStatus: prev?.thesisStatus ?? 'INTACT',
      lastEvaluatedAt: Date.now(),
      lastActionNote: `Lifecycle policy updated (auto=${updates.autoManaged ?? prev?.autoManaged ?? true}, mode=${updates.trailingMode ?? prev?.trailingMode ?? 'ATR_DYNAMIC'})`,
      initialStopLevel: prev?.initialStopLevel ?? pos.stopLevel,
      initialProfitLevel: prev?.initialProfitLevel ?? pos.profitLevel,
    };
    this.lifecycleStates.set(dealId, next);
    this.broadcast({
      type: 'lifecycle',
      payload: {
        lifecycleStates: Object.fromEntries(this.lifecycleStates.entries()),
        lifecycleEvents: this.lifecycleEvents,
      },
    });
    return next;
  }

  async evaluateOpenPositionsLifecycle(): Promise<LifecycleEventRecord[]> {
    const activeIds = new Set(this.positions.map((p) => p.dealId));
    for (const dealId of this.lifecycleStates.keys()) {
      if (!activeIds.has(dealId)) {
        this.lifecycleStates.delete(dealId);
      }
    }

    const newEvents: LifecycleEventRecord[] = [];
    const globalAuto = Boolean(this.riskPolicy.autoLifecycleManagement ?? true);

    for (const pos of this.positions) {
      if (this.lifecycleBusyDeals.has(pos.dealId)) continue;
      let intel = this.marketIntelligence.get(pos.epic) ?? null;
      if (!intel) {
        intel = await this.computeIntelligenceForEpic(pos.epic, 'MINUTE_15').catch(() => null);
      }

      const plan = evaluatePositionLifecycle({
        position: pos,
        prevState: this.lifecycleStates.get(pos.dealId),
        quote: this.quotes.get(pos.epic),
        instrument: this.instruments.get(pos.epic),
        intelligence: intel,
        globalAutoEnabled: globalAuto,
      });

      this.lifecycleStates.set(pos.dealId, plan.state);

      if (plan.action === 'TIGHTEN_STOP' && plan.newStopLevel !== undefined) {
        if (this.info.environment === 'live' && !this.isLiveTradingAllowed()) continue;
        this.lifecycleBusyDeals.add(pos.dealId);
        const prevStop = pos.stopLevel;
        const ledger = this.recordMaintenanceOrder({
          action: 'MODIFY',
          source: 'LIFECYCLE',
          epic: pos.epic,
          orderKind: 'MARKET',
          direction: pos.direction,
          size: pos.size,
          dealId: pos.dealId,
          reason: plan.reason,
        });
        try {
          const res = await this.rest.modifyPosition(pos.dealId, {
            stopLevel: plan.newStopLevel,
            profitLevel: plan.newProfitLevel ?? null,
          });
          ledger.dealReference = res.dealReference;
          ledger.state = 'PENDING_CONFIRMATION';
          const confirm = await this.rest.confirmDeal(res.dealReference);
          ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
          ledger.updatedAt = Date.now();
          if (confirm.dealStatus === 'ACCEPTED') {
            newEvents.push(
              this.appendLifecycleEvent({
                dealId: pos.dealId,
                epic: pos.epic,
                stage: 'TRAIL',
                action: 'TIGHTEN_STOP',
                reason: plan.reason,
                previousStopLevel: prevStop,
                newStopLevel: plan.newStopLevel,
                previousProfitLevel: pos.profitLevel,
                newProfitLevel: plan.newProfitLevel,
                unrealizedPnl: pos.upl,
                orderId: ledger.internalOrderId,
              }),
            );
          }
          await this.runReconciliation().catch(() => undefined);
        } catch (err) {
          ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
          ledger.reason = err instanceof Error ? err.message : 'Lifecycle SL tighten failed';
          ledger.updatedAt = Date.now();
          await this.runReconciliation().catch(() => undefined);
        } finally {
          this.lifecycleBusyDeals.delete(pos.dealId);
        }
      } else if (plan.action === 'CLOSE_INVALIDATED') {
        if (this.info.environment === 'live' && !this.isLiveTradingAllowed()) continue;
        this.lifecycleBusyDeals.add(pos.dealId);
        const ledger = this.recordMaintenanceOrder({
          action: 'CLOSE',
          source: 'LIFECYCLE',
          epic: pos.epic,
          orderKind: 'MARKET',
          direction: pos.direction === 'BUY' ? 'SELL' : 'BUY',
          size: pos.size,
          dealId: pos.dealId,
          reason: plan.reason,
        });
        try {
          const res = await this.rest.closePosition(pos.dealId);
          ledger.dealReference = res.dealReference;
          ledger.state = 'PENDING_CONFIRMATION';
          const confirm = await this.rest.confirmDeal(res.dealReference);
          ledger.state = confirm.dealStatus === 'ACCEPTED' ? 'CONFIRMED' : 'BROKER_REJECTED';
          ledger.updatedAt = Date.now();
          if (confirm.dealStatus === 'ACCEPTED') {
            newEvents.push(
              this.appendLifecycleEvent({
                dealId: pos.dealId,
                epic: pos.epic,
                stage: 'EXIT',
                action: 'CLOSE_INVALIDATED',
                reason: plan.reason,
                previousStopLevel: pos.stopLevel,
                previousProfitLevel: pos.profitLevel,
                unrealizedPnl: pos.upl,
                orderId: ledger.internalOrderId,
              }),
            );
          }
          await this.runReconciliation().catch(() => undefined);
        } catch (err) {
          ledger.state = err instanceof CapitalApiError && err.status < 500 ? 'BROKER_REJECTED' : 'UNRESOLVED';
          ledger.reason = err instanceof Error ? err.message : 'Lifecycle exit failed';
          ledger.updatedAt = Date.now();
          await this.runReconciliation().catch(() => undefined);
        } finally {
          this.lifecycleBusyDeals.delete(pos.dealId);
        }
      }
    }

    this.broadcast({
      type: 'lifecycle',
      payload: {
        lifecycleStates: Object.fromEntries(this.lifecycleStates.entries()),
        lifecycleEvents: this.lifecycleEvents,
      },
    });
    return newEvents;
  }

  async runAiAdvisoryAnalysis(): Promise<AiAdvisoryInsight> {
    if (this.activeChartEpic && !this.marketIntelligence.has(this.activeChartEpic)) {
      await this.computeIntelligenceForEpic(this.activeChartEpic, this.activeChartResolution).catch(() => null);
    }
    const activeAccount = this.getActiveAccount();
    const insight = await generateAdvisoryIntelligence({
      environment: this.info.environment,
      equity: activeAccount?.balance.balance ?? 0,
      currency: activeAccount?.currency ?? this.info.currencyIsoCode ?? 'USD',
      intelligenceReports: Array.from(this.marketIntelligence.values()),
      strategies: this.strategies,
      positions: this.positions,
      lifecycleStates: Object.fromEntries(this.lifecycleStates.entries()),
      riskPolicy: this.riskPolicy,
    });
    this.aiAdvisory = insight;
    this.broadcast({ type: 'ai_advisory', payload: insight });
    return insight;
  }

  hydrateWorkspace(input: {
    strategies?: StrategyConfig[];
    riskPolicy?: Partial<RiskPolicy>;
    orderLedger?: OrderLedgerRecord[];
    lifecycleEvents?: LifecycleEventRecord[];
    riskAudits?: RiskDecisionAudit[];
  }): WorkspaceSnapshot {
    if (input.riskPolicy) {
      this.riskPolicy = { ...this.riskPolicy, ...input.riskPolicy };
    }
    if (Array.isArray(input.strategies) && input.strategies.length > 0) {
      const liveBlocked = this.info.environment === 'live' && !this.isLiveTradingAllowed();
      this.strategies = input.strategies.map((s) => ({
        ...s,
        armed: liveBlocked || this.riskPolicy.killSwitchActive ? false : Boolean(s.armed),
        lastIndicator: s.lastIndicator ?? null,
        lastSignal: s.lastSignal ?? null,
      }));
      this.recomputeStreamSubscriptions();
    }
    if (Array.isArray(input.orderLedger) && input.orderLedger.length > 0) {
      const byId = new Map<string, OrderLedgerRecord>();
      for (const o of [...this.orderLedger, ...input.orderLedger]) {
        if (!byId.has(o.internalOrderId)) {
          byId.set(o.internalOrderId, o);
        }
      }
      this.orderLedger = Array.from(byId.values())
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 200);
      this.recomputeReservedExposure();
    }
    if (Array.isArray(input.riskAudits) && input.riskAudits.length > 0) {
      const byId = new Map<string, RiskDecisionAudit>();
      for (const r of [...this.riskAudits, ...input.riskAudits]) {
        if (!byId.has(r.id)) byId.set(r.id, r);
      }
      this.riskAudits = Array.from(byId.values())
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 200);
    }
    if (Array.isArray(input.lifecycleEvents) && input.lifecycleEvents.length > 0) {
      const byId = new Map<string, LifecycleEventRecord>();
      for (const e of [...this.lifecycleEvents, ...input.lifecycleEvents]) {
        if (!byId.has(e.eventId)) byId.set(e.eventId, e);
      }
      this.lifecycleEvents = Array.from(byId.values())
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 200);
    }
    const snap = this.getSnapshot();
    this.broadcast({ type: 'snapshot', payload: snap });
    return snap;
  }

  // =========================================================================
  // RISK POLICY, KILL SWITCH & RECONCILIATION
  // =========================================================================

  updateRiskPolicy(updates: Partial<RiskPolicy>): RiskPolicy {
    this.riskPolicy = { ...this.riskPolicy, ...updates };
    if (this.riskPolicy.killSwitchActive) {
      for (const s of this.strategies) {
        s.armed = false;
      }
      this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    }
    this.broadcast({ type: 'risk', payload: { riskPolicy: this.riskPolicy, riskAudits: this.riskAudits } });
    this.broadcast({ type: 'health', payload: this.getHealth() });
    return this.riskPolicy;
  }

  triggerKillSwitch(active: boolean): { riskPolicy: RiskPolicy; strategies: StrategyConfig[] } {
    this.riskPolicy.killSwitchActive = active;
    if (active) {
      for (const s of this.strategies) {
        s.armed = false;
      }
    }
    this.broadcast({ type: 'risk', payload: { riskPolicy: this.riskPolicy, riskAudits: this.riskAudits } });
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    this.broadcast({ type: 'health', payload: this.getHealth() });
    return { riskPolicy: this.riskPolicy, strategies: this.strategies };
  }

  async runReconciliation(): Promise<ReconciliationReport> {
    // Attempt authoritative recovery for unresolved orders that possess a dealReference
    for (const order of this.orderLedger) {
      if ((order.state === 'UNRESOLVED' || order.state === 'PENDING_CONFIRMATION') && order.dealReference) {
        try {
          const confirm = await this.rest.confirmDeal(order.dealReference, 1);
          order.dealId = confirm.dealId || confirm.affectedDeals?.[0]?.dealId || order.dealId;
          if (confirm.dealStatus === 'ACCEPTED') {
            order.state = 'CONFIRMED';
            order.reservedExposure = 0;
            order.reason = 'Resolved via Capital.com confirmation reconciliation';
          } else if (confirm.dealStatus === 'REJECTED') {
            order.state = 'BROKER_REJECTED';
            order.reservedExposure = 0;
            order.reason = confirm.reason ?? 'Broker rejected during reconciliation';
          }
          order.updatedAt = Date.now();
        } catch {
          // Remains UNRESOLVED until Capital.com returns an authoritative confirmation
        }
      }
    }

    this.recomputeReservedExposure();
    await this.syncAccountPortfolio();

    const discrepancies: string[] = [];
    const unresolvedOrders = this.orderLedger.filter(
      (o) => o.state === 'UNRESOLVED' || o.state === 'PENDING_CONFIRMATION',
    );
    if (unresolvedOrders.length > 0) {
      discrepancies.push(
        `${unresolvedOrders.length} order(s) remain UNRESOLVED awaiting Capital.com confirmation`,
      );
    }

    const activeAccount = this.getActiveAccount();
    if (!activeAccount) {
      discrepancies.push('Active Capital.com account record unavailable');
    }
    if (!this.lastRestOk) {
      discrepancies.push('Capital.com REST portfolio sync failed');
    }

    const report: ReconciliationReport = {
      checkedAt: Date.now(),
      brokerPositionCount: this.positions.length,
      brokerWorkingOrderCount: this.workingOrders.length,
      unresolvedOrdersCount: unresolvedOrders.length,
      discrepancies,
      inSync: discrepancies.length === 0,
    };
    this.reconciliation = report;
    this.broadcast({ type: 'reconciliation', payload: report });
    this.broadcast({ type: 'health', payload: this.getHealth() });
    return report;
  }

  getStreamBudget(): StreamBudgetState {
    return {
      subscribedEpics: [...this.subscribedEpics],
      pinnedEpics: [...this.pinnedEpics],
      maxStreams: 40,
      activeChartEpic: this.activeChartEpic,
      activeChartResolution: this.activeChartResolution,
    };
  }

  getHealth(): SystemHealth {
    const now = Date.now();
    let staleCount = 0;
    for (const epic of this.subscribedEpics) {
      const q = this.quotes.get(epic);
      if (!q || now - q.receivedAt > this.riskPolicy.maxFeedStalenessMs) {
        staleCount += 1;
      }
    }

    return {
      environment: this.info.environment,
      liveExecutionAllowed: this.info.environment === 'demo' || this.isLiveTradingAllowed(),
      restConnected: this.lastRestOk,
      wsConnected: this.info.wsConnected,
      subscribedCount: this.subscribedEpics.length,
      maxStreams: 40,
      killSwitchActive: this.riskPolicy.killSwitchActive,
      reconciliationInSync: this.reconciliation?.inSync ?? true,
      lastReconciledAt: this.reconciliation?.checkedAt ?? null,
      staleEpicsCount: staleCount,
    };
  }

  getSnapshot(): WorkspaceSnapshot {
    return {
      session: this.info,
      streamBudget: this.getStreamBudget(),
      quotes: Object.fromEntries(this.quotes.entries()),
      instruments: Object.fromEntries(this.instruments.entries()),
      positions: this.positions,
      workingOrders: this.workingOrders,
      orderLedger: this.orderLedger,
      strategies: this.strategies,
      signals: this.signals,
      riskPolicy: this.riskPolicy,
      riskAudits: this.riskAudits,
      reconciliation: this.reconciliation,
      health: this.getHealth(),
      marketIntelligence: Object.fromEntries(this.marketIntelligence.entries()),
      correlations: this.correlations,
      lifecycleStates: Object.fromEntries(this.lifecycleStates.entries()),
      lifecycleEvents: this.lifecycleEvents,
      aiAdvisory: this.aiAdvisory,
    };
  }
}

export class SessionManager {
  private sessions = new Map<string, TradingSession>();

  async connect(params: {
    environment: BrokerEnvironment;
    apiKey: string;
    identifier: string;
    password: string;
  }): Promise<{ sessionToken: string; snapshot: WorkspaceSnapshot }> {
    const rest = new CapitalRestClient(params.environment);
    const [timeInfo, auth] = await Promise.all([
      rest.getServerTime().catch(() => ({ serverTime: undefined, latencyMs: undefined })),
      rest.authenticate(params.apiKey, params.identifier, params.password),
    ]);

    const preferences = await rest.getAccountPreferences().catch(() => null);
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const session = new TradingSession(
      sessionToken,
      rest,
      auth,
      preferences,
      timeInfo.serverTime,
      timeInfo.latencyMs,
    );

    await session.initialize();
    this.sessions.set(sessionToken, session);
    return { sessionToken, snapshot: session.getSnapshot() };
  }

  get(sessionToken: string | undefined): TradingSession | undefined {
    if (!sessionToken) return undefined;
    return this.sessions.get(sessionToken);
  }

  async disconnect(sessionToken: string): Promise<void> {
    const session = this.sessions.get(sessionToken);
    if (!session) return;
    this.sessions.delete(sessionToken);
    await session.destroy();
  }
}
