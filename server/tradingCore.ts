import crypto from 'node:crypto';
import type WebSocket from 'ws';
import {
  CapitalApiError,
  CapitalRestClient,
  CapitalStreamClient,
} from './capitalClient.ts';
import { computeIndicatorSnapshot, evaluateStrategy } from './indicators.ts';
import type {
  AccountPreferences,
  ActivityItem,
  BrokerAccount,
  BrokerEnvironment,
  BrokerSessionInfo,
  ChartResolution,
  ClientSentiment,
  LiveQuote,
  MarketInstrument,
  MarketNode,
  OhlcCandle,
  OrderDirection,
  OrderLedgerRecord,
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
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'GOLD',
  'OIL_CRUDE',
  'US100',
  'US500',
  'DE40',
  'BTCUSD',
  'ETHUSD',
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
  };
  private riskAudits: RiskDecisionAudit[] = [];
  private reservedExposure = 0;
  private riskMutex: Promise<void> = Promise.resolve();
  private reconciliation: ReconciliationReport | null = null;

  private wsClients = new Set<WebSocket>();
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private strategyTimer: NodeJS.Timeout | null = null;
  private lastRestOk = true;
  private destroyed = false;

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
  ) {
    this.sessionToken = sessionToken;
    this.rest = rest;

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

    this.stream = new CapitalStreamClient(auth.cst, auth.securityToken, {
      onStatusChange: (connected) => {
        this.info.wsConnected = connected;
        this.broadcast({ type: 'health', payload: this.getHealth() });
      },
      onQuote: (quote) => {
        this.quotes.set(quote.epic, quote);
        this.updateInstrumentSnapshotFromQuote(quote);
        this.updateCurrentCandlesFromQuote(quote);
        this.broadcast({ type: 'quote', payload: quote });
      },
      onOhlc: (epic, resolution, candle) => {
        this.upsertCandle(epic, resolution, candle);
        this.broadcast({ type: 'candle', payload: { epic, resolution, candle } });
      },
    });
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
    const posEpics = this.positions.map((p) => p.epic).filter(Boolean);
    this.pinnedEpics = Array.from(new Set([...posEpics, ...validEpics])).slice(0, 25);
    this.activeChartEpic = this.pinnedEpics[0] ?? validEpics[0] ?? null;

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
    const primaryEpic = this.activeChartEpic ?? 'EURUSD';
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
        parameters: { ...DEFAULT_STRATEGY_PARAMS },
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

    // 5. Keepalive & periodic reconciliation (every 4 minutes < 10m Capital.com timeout)
    this.keepaliveTimer = setInterval(() => {
      void this.performKeepalive();
    }, 240_000);

    // 6. Strategy runtime loop (every 5 seconds evaluates live candles)
    this.strategyTimer = setInterval(() => {
      void this.evaluateActiveStrategies();
    }, 5000);

    // Run initial strategy calculation immediately
    void this.evaluateActiveStrategies();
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
    const existing = this.orderLedger.find((o) => o.idempotencyKey === idempotencyKey);
    if (existing) return existing;

    // Ensure instrument metadata is loaded for dealing rules validation
    if (!this.instruments.has(req.epic)) {
      try {
        const inst = await this.rest.getMarketDetails(req.epic);
        this.instruments.set(inst.epic, inst);
      } catch {
        // Proceed to risk check which will catch missing metadata if needed
      }
    }

    let orderRecord!: OrderLedgerRecord;
    let reservedAmount = 0;

    // Atomic risk reservation under mutex
    const approved = await this.withRiskLock(async () => {
      const now = Date.now();
      const internalOrderId = `ORD-${now}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      orderRecord = {
        internalOrderId,
        idempotencyKey,
        source: req.source,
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
        createdAt: now,
        updatedAt: now,
      };
      this.orderLedger.unshift(orderRecord);
      if (this.orderLedger.length > 200) this.orderLedger.pop();

      const reasons: string[] = [];
      const inst = this.instruments.get(req.epic);
      const quote = this.quotes.get(req.epic);
      const account = this.getActiveAccount();

      if (this.riskPolicy.killSwitchActive) {
        reasons.push('Global Kill Switch is ACTIVE');
      }
      if (!this.lastRestOk) {
        reasons.push('Broker REST connectivity degraded');
      }
      if (this.riskPolicy.haltOnReconciliationMismatch && this.reconciliation && !this.reconciliation.inSync) {
        reasons.push('Reconciliation mismatch active');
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
      if (inst && !inst.stopLimitEligible && (req.stopLevel !== undefined || req.profitLevel !== undefined)) {
        reasons.push('Stop-loss / take-profit not supported on this Capital.com instrument type');
      }
      if (this.positions.length >= this.riskPolicy.maxOpenPositions && req.orderKind === 'MARKET') {
        reasons.push(`Open positions (${this.positions.length}) at max limit (${this.riskPolicy.maxOpenPositions})`);
      }
      if (!quote && (!inst || inst.bid === undefined)) {
        reasons.push(`No live market quote available for ${req.epic}`);
      } else if (quote && now - quote.receivedAt > this.riskPolicy.maxFeedStalenessMs && !this.info.wsConnected) {
        reasons.push(`Market quote for ${req.epic} is stale (${Math.round((now - quote.receivedAt) / 1000)}s old)`);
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
        return false;
      }

      reservedAmount = estimatedExposure;
      this.reservedExposure += reservedAmount;
      orderRecord.state = 'APPROVED';
      orderRecord.updatedAt = Date.now();
      return true;
    });

    this.broadcast({ type: 'risk', payload: { riskPolicy: this.riskPolicy, riskAudits: this.riskAudits } });

    if (!approved) {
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
        orderRecord.reason = 'Deal confirmed by Capital.com';
      } else {
        orderRecord.state = 'BROKER_REJECTED';
        orderRecord.reason = confirm.reason ?? `Broker deal status: ${confirm.dealStatus}`;
      }
      orderRecord.updatedAt = Date.now();
    } catch (err) {
      if (err instanceof CapitalApiError) {
        if (err.status === 504) {
          orderRecord.state = 'UNRESOLVED';
          orderRecord.reason = err.message;
        } else {
          orderRecord.state = 'BROKER_REJECTED';
          orderRecord.reason = err.message;
        }
      } else {
        orderRecord.state = 'UNRESOLVED';
        orderRecord.reason = err instanceof Error ? err.message : 'Unknown execution error';
      }
      orderRecord.updatedAt = Date.now();
    } finally {
      this.reservedExposure = Math.max(0, this.reservedExposure - reservedAmount);
      await this.syncAccountPortfolio().catch(() => undefined);
      await this.runReconciliation().catch(() => undefined);
    }

    return orderRecord;
  }

  async modifyPosition(
    dealId: string,
    updates: { stopLevel?: number | null; profitLevel?: number | null; guaranteedStop?: boolean; trailingStop?: boolean },
  ): Promise<{ dealReference: string; status: string }> {
    const res = await this.rest.modifyPosition(dealId, updates);
    const confirm = await this.rest.confirmDeal(res.dealReference);
    await this.syncAccountPortfolio();
    return { dealReference: res.dealReference, status: confirm.dealStatus };
  }

  async closePosition(dealId: string): Promise<{ dealReference: string; status: string }> {
    const res = await this.rest.closePosition(dealId);
    const confirm = await this.rest.confirmDeal(res.dealReference);
    await this.syncAccountPortfolio();
    return { dealReference: res.dealReference, status: confirm.dealStatus };
  }

  async modifyWorkingOrder(
    dealId: string,
    updates: { level?: number; stopLevel?: number | null; profitLevel?: number | null },
  ): Promise<{ dealReference: string; status: string }> {
    const res = await this.rest.modifyWorkingOrder(dealId, updates);
    const confirm = await this.rest.confirmDeal(res.dealReference);
    await this.syncAccountPortfolio();
    return { dealReference: res.dealReference, status: confirm.dealStatus };
  }

  async cancelWorkingOrder(dealId: string): Promise<{ dealReference: string; status: string }> {
    const res = await this.rest.cancelWorkingOrder(dealId);
    const confirm = await this.rest.confirmDeal(res.dealReference);
    await this.syncAccountPortfolio();
    return { dealReference: res.dealReference, status: confirm.dealStatus };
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

    this.recomputeStreamSubscriptions();
    void this.evaluateSingleStrategy(strat);
    this.broadcast({ type: 'strategies', payload: { strategies: this.strategies, signals: this.signals } });
    return strat;
  }

  setStrategyArmed(id: string, armed: boolean): StrategyConfig {
    const strat = this.strategies.find((s) => s.id === id);
    if (!strat) throw new CapitalApiError('Strategy not found', 404);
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

      const evaluation = evaluateStrategy(strat, series);
      strat.lastEvaluatedAt = Date.now();
      if (!evaluation) {
        strat.lastIndicator = computeIndicatorSnapshot(series, strat.parameters);
        return;
      }

      strat.lastIndicator = evaluation.indicators;
      const signalEvent: StrategySignalEvent = {
        id: `SIG-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        strategyId: strat.id,
        strategyName: strat.name,
        epic: strat.epic,
        direction: evaluation.direction,
        reason: evaluation.reason,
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
        if (strat.armed && !this.riskPolicy.killSwitchActive) {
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
    await this.syncAccountPortfolio();
    const discrepancies: string[] = [];
    const unresolvedOrders = this.orderLedger.filter((o) => o.state === 'UNRESOLVED' || o.state === 'PENDING_CONFIRMATION');
    if (unresolvedOrders.length > 0) {
      discrepancies.push(`${unresolvedOrders.length} order(s) awaiting Capital.com deal confirmation`);
    }

    const activeAccount = this.getActiveAccount();
    if (!activeAccount) {
      discrepancies.push('Active Capital.com account record unavailable');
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
