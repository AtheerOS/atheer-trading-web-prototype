import crypto from 'node:crypto';
import WebSocket from 'ws';
import type {
  AccountPreferences,
  ActivityItem,
  BrokerAccount,
  BrokerEnvironment,
  ChartResolution,
  ClientSentiment,
  LiveQuote,
  MarketInstrument,
  MarketNode,
  OhlcCandle,
  OrderDirection,
  PositionRecord,
  TransactionItem,
  WorkingOrderRecord,
  WorkingOrderType,
} from '../src/types/trading.ts';

const CAPITAL_REST_BASES: Record<BrokerEnvironment, string> = {
  demo: 'https://demo-api-capital.backend-capital.com',
  live: 'https://api-capital.backend-capital.com',
};

const CAPITAL_WS_URL = 'wss://api-streaming-capital.backend-capital.com/connect';

export class CapitalApiError extends Error {
  status: number;
  errorCode?: string;

  constructor(message: string, status: number, errorCode?: string) {
    super(message);
    this.name = 'CapitalApiError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

interface SessionCredentials {
  apiKey: string;
  cst: string;
  securityToken: string;
}

class SlidingWindowRateLimiter {
  private timestamps: number[] = [];
  private queue: Promise<void> = Promise.resolve();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly minGapMs: number;
  private lastDispatchedAt = 0;

  constructor(maxRequests: number, windowMs: number, minGapMs = 0) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.minGapMs = minGapMs;
  }

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const now = Date.now();
      this.timestamps = this.timestamps.filter((t) => now - t < this.windowMs);

      if (this.timestamps.length >= this.maxRequests) {
        const oldest = this.timestamps[0];
        const waitMs = Math.max(25, this.windowMs - (now - oldest) + 15);
        await new Promise((r) => setTimeout(r, waitMs));
      }

      const afterWindow = Date.now();
      const sinceLast = afterWindow - this.lastDispatchedAt;
      if (this.minGapMs > 0 && sinceLast < this.minGapMs) {
        await new Promise((r) => setTimeout(r, this.minGapMs - sinceLast));
      }

      const dispatchTime = Date.now();
      this.lastDispatchedAt = dispatchTime;
      this.timestamps.push(dispatchTime);
      return fn();
    });

    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }
}

export interface CapitalSessionAuthResult {
  environment: BrokerEnvironment;
  cst: string;
  securityToken: string;
  currentAccountId: string;
  clientId?: string;
  currencyIsoCode?: string;
  timezoneOffset?: number;
  accounts: BrokerAccount[];
  streamEndpoint?: string;
}

export interface OpenPositionInput {
  epic: string;
  direction: OrderDirection;
  size: number;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
  trailingStop?: boolean;
  stopDistance?: number;
}

export interface CreateWorkingOrderInput {
  epic: string;
  direction: OrderDirection;
  size: number;
  level: number;
  type: WorkingOrderType;
  timeInForce?: 'GOOD_TILL_CANCELLED' | 'GOOD_TILL_DATE';
  goodTillDate?: string;
  stopLevel?: number;
  profitLevel?: number;
  guaranteedStop?: boolean;
}

export interface DealConfirmResult {
  date: string;
  status: string;
  reason?: string;
  dealStatus: 'ACCEPTED' | 'REJECTED' | string;
  epic: string;
  dealReference: string;
  dealId: string;
  affectedDeals: Array<{ dealId: string; status: string }>;
  level?: number;
  size?: number;
  direction?: OrderDirection;
}

function parseNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseTimestampSec(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const asNum = Number(val);
    if (Number.isFinite(asNum)) {
      return asNum > 1e12 ? Math.floor(asNum / 1000) : Math.floor(asNum);
    }
    const iso = Date.parse(val.endsWith('Z') ? val : `${val}Z`);
    if (Number.isFinite(iso)) return Math.floor(iso / 1000);
  }
  return undefined;
}

function encryptCapitalPassword(password: string, encryptionKeyB64: string, timeStamp: number): string {
  const payload = Buffer.from(`${password}|${timeStamp}`, 'utf8').toString('base64');
  const keyDer = Buffer.from(encryptionKeyB64, 'base64');
  const pubKey = crypto.createPublicKey({
    key: keyDer,
    format: 'der',
    type: 'spki',
  });
  const encrypted = crypto.publicEncrypt(
    {
      key: pubKey,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(payload, 'utf8'),
  );
  return encrypted.toString('base64');
}

function mapInstrumentFromApi(raw: Record<string, unknown>, details?: Record<string, unknown>): MarketInstrument {
  const instr = (details?.instrument as Record<string, unknown> | undefined) ?? raw;
  const snap = (details?.snapshot as Record<string, unknown> | undefined) ?? raw;
  const rules = (details?.dealingRules as Record<string, unknown> | undefined) ?? {};

  const minDeal = (rules.minDealSize as Record<string, unknown> | undefined)?.value;
  const maxDeal = (rules.maxDealSize as Record<string, unknown> | undefined)?.value;
  const minStopDist = (rules.minStopOrProfitDistance as Record<string, unknown> | undefined)?.value;
  const minStepDist = (rules.minStepDistance as Record<string, unknown> | undefined)?.value;

  const instrumentType = String(instr.type ?? raw.instrumentType ?? 'CURRENCIES');
  const isRealStock = instrumentType.toUpperCase() === 'SHARES' && raw.stopLimitEligible === false;

  return {
    epic: String(instr.epic ?? raw.epic ?? ''),
    instrumentName: String(instr.name ?? raw.instrumentName ?? instr.epic ?? raw.epic ?? ''),
    instrumentType,
    marketStatus: String(snap.marketStatus ?? raw.marketStatus ?? 'UNKNOWN'),
    symbol: instr.symbol ? String(instr.symbol) : undefined,
    currency: instr.currency ? String(instr.currency) : undefined,
    lotSize: parseNumber(instr.lotSize ?? raw.lotSize),
    scalingFactor: parseNumber(snap.scalingFactor ?? raw.scalingFactor),
    marginFactor: parseNumber(instr.marginFactor),
    marginFactorUnit: instr.marginFactorUnit ? String(instr.marginFactorUnit) : undefined,
    bid: parseNumber(snap.bid ?? raw.bid),
    offer: parseNumber(snap.offer ?? raw.offer),
    high: parseNumber(snap.high ?? raw.high),
    low: parseNumber(snap.low ?? raw.low),
    percentageChange: parseNumber(snap.percentageChange ?? raw.percentageChange),
    netChange: parseNumber(snap.netChange ?? raw.netChange),
    minDealSize: parseNumber(minDeal) ?? 0.01,
    maxDealSize: parseNumber(maxDeal),
    minStopOrProfitDistance: parseNumber(minStopDist),
    minStepDistance: parseNumber(minStepDist),
    stopLimitEligible: !isRealStock && instrumentType.toUpperCase() !== 'REAL_SHARES',
    guaranteedStopAllowed: Boolean(instr.guaranteedStopAllowed ?? true),
    trailingStopAllowed: Boolean(instr.trailingStopAllowed ?? true),
    streamingPricesAvailable: Boolean(raw.streamingPricesAvailable ?? snap.streamingPricesAvailable ?? true),
    updateTimeUTC: snap.updateTimeUTC ? String(snap.updateTimeUTC) : raw.updateTimeUTC ? String(raw.updateTimeUTC) : undefined,
    openingHours: (instr.openingHours as Record<string, string[]> | undefined) ?? undefined,
  };
}

export interface CapitalClientOptions {
  fetchImpl?: typeof fetch;
}

export class CapitalRestClient {
  private readonly environment: BrokerEnvironment;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly generalLimiter = new SlidingWindowRateLimiter(9, 1000, 35);
  private readonly executionLimiter = new SlidingWindowRateLimiter(8, 1000, 120);
  private creds: SessionCredentials | null = null;

  constructor(environment: BrokerEnvironment, options?: CapitalClientOptions) {
    this.environment = environment;
    this.baseUrl = CAPITAL_REST_BASES[environment];
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  getEnvironment(): BrokerEnvironment {
    return this.environment;
  }

  getTokens(): SessionCredentials | null {
    return this.creds;
  }

  private async rawRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    options?: {
      body?: unknown;
      apiKeyOverride?: string;
      requireAuth?: boolean;
      isExecution?: boolean;
    },
  ): Promise<{ data: T; headers: Headers; latencyMs: number }> {
    const limiter = options?.isExecution ? this.executionLimiter : this.generalLimiter;
    return limiter.schedule(async () => {
      const url = new URL(path, this.baseUrl);
      if (url.origin !== this.baseUrl) {
        throw new CapitalApiError('Blocked outbound request outside Capital.com host allowlist', 400);
      }

      const headers: Record<string, string> = {
        Accept: 'application/json',
      };

      if (options?.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      if (options?.apiKeyOverride) {
        headers['X-CAP-API-KEY'] = options.apiKeyOverride;
      } else if (this.creds) {
        headers['X-CAP-API-KEY'] = this.creds.apiKey;
        headers['CST'] = this.creds.cst;
        headers['X-SECURITY-TOKEN'] = this.creds.securityToken;
      } else if (options?.requireAuth !== false) {
        throw new CapitalApiError('No active Capital.com session tokens', 401);
      }

      const startedAt = Date.now();
      const response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
      const latencyMs = Date.now() - startedAt;

      const text = await response.text();
      let parsed: unknown = {};
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { raw: text };
        }
      }

      if (!response.ok) {
        const errObj = parsed as Record<string, unknown>;
        const errorCode = errObj.errorCode ? String(errObj.errorCode) : undefined;
        const msg = errorCode
          ? `Capital.com API error (${response.status}): ${errorCode}`
          : `Capital.com API request failed with HTTP ${response.status}`;
        throw new CapitalApiError(msg, response.status, errorCode);
      }

      return { data: parsed as T, headers: response.headers, latencyMs };
    });
  }

  async getServerTime(): Promise<{ serverTime: string; latencyMs: number }> {
    const res = await this.rawRequest<{ serverTime: string }>('GET', '/api/v1/time', { requireAuth: false });
    return { serverTime: res.data.serverTime, latencyMs: res.latencyMs };
  }

  async authenticate(apiKey: string, identifier: string, password: string): Promise<CapitalSessionAuthResult> {
    const cleanApiKey = apiKey.replace(/[\r\n\s]+/g, '').replace(/^["']|["']$/g, '');
    const cleanIdentifier = identifier.trim();
    let sessionBody: Record<string, unknown>;

    try {
      const encRes = await this.rawRequest<{ encryptionKey: string; timeStamp: number }>(
        'GET',
        '/api/v1/session/encryptionKey',
        { apiKeyOverride: cleanApiKey, requireAuth: false },
      );

      if (encRes.data.encryptionKey && encRes.data.timeStamp) {
        const encrypted = encryptCapitalPassword(password, encRes.data.encryptionKey, encRes.data.timeStamp);
        sessionBody = {
          identifier: cleanIdentifier,
          password: encrypted,
          encryptedPassword: true,
        };
      } else {
        sessionBody = {
          identifier: cleanIdentifier,
          password,
          encryptedPassword: false,
        };
      }
    } catch (err) {
      if (
        err instanceof CapitalApiError &&
        (err.errorCode === 'error.invalid.api.key' || err.status === 401 || err.status === 403)
      ) {
        throw err;
      }
      sessionBody = {
        identifier: cleanIdentifier,
        password,
        encryptedPassword: false,
      };
    }

    let loginRes;
    try {
      loginRes = await this.rawRequest<Record<string, unknown>>('POST', '/api/v1/session', {
        body: sessionBody,
        apiKeyOverride: cleanApiKey,
        requireAuth: false,
      });
    } catch (err) {
      if (
        sessionBody.encryptedPassword === true &&
        err instanceof CapitalApiError &&
        err.errorCode &&
        err.errorCode.includes('encrypted')
      ) {
        loginRes = await this.rawRequest<Record<string, unknown>>('POST', '/api/v1/session', {
          body: { identifier: cleanIdentifier, password, encryptedPassword: false },
          apiKeyOverride: cleanApiKey,
          requireAuth: false,
        });
      } else {
        throw err;
      }
    }

    const cst = loginRes.headers.get('cst') ?? loginRes.headers.get('CST') ?? '';
    const securityToken = loginRes.headers.get('x-security-token') ?? loginRes.headers.get('X-SECURITY-TOKEN') ?? '';

    if (!cst || !securityToken) {
      throw new CapitalApiError('Capital.com authentication did not return CST / X-SECURITY-TOKEN headers', 502);
    }

    this.creds = { apiKey: cleanApiKey, cst, securityToken };

    const body = loginRes.data;
    const rawAccounts = Array.isArray(body.accounts) ? (body.accounts as Array<Record<string, unknown>>) : [];
    const accounts: BrokerAccount[] = rawAccounts.map((acc) => {
      const bal = (acc.balance as Record<string, unknown> | undefined) ?? {};
      return {
        accountId: String(acc.accountId ?? ''),
        accountName: String(acc.accountName ?? 'Trading Account'),
        accountType: String(acc.accountType ?? 'CFD'),
        preferred: Boolean(acc.preferred),
        currency: String(acc.currency ?? body.currencyIsoCode ?? 'USD'),
        symbol: String(acc.symbol ?? '$'),
        status: String(acc.status ?? 'ENABLED'),
        balance: {
          balance: parseNumber(bal.balance) ?? 0,
          deposit: parseNumber(bal.deposit) ?? 0,
          profitLoss: parseNumber(bal.profitLoss) ?? 0,
          available: parseNumber(bal.available) ?? 0,
        },
      };
    });

    return {
      environment: this.environment,
      cst,
      securityToken,
      currentAccountId: String(body.currentAccountId ?? accounts[0]?.accountId ?? ''),
      clientId: body.clientId ? String(body.clientId) : undefined,
      currencyIsoCode: body.currencyIsoCode ? String(body.currencyIsoCode) : undefined,
      timezoneOffset: parseNumber(body.timezoneOffset),
      accounts,
      streamEndpoint: body.streamEndpoint ? String(body.streamEndpoint) : CAPITAL_WS_URL,
    };
  }

  async ping(): Promise<number> {
    const res = await this.rawRequest<{ status?: string }>('GET', '/api/v1/ping');
    return res.latencyMs;
  }

  async closeSession(): Promise<void> {
    if (!this.creds) return;
    try {
      await this.rawRequest('DELETE', '/api/v1/session');
    } catch {
      // Best-effort remote logout
    } finally {
      this.creds = null;
    }
  }

  async switchAccount(accountId: string): Promise<{ trailingStopsEnabled?: boolean }> {
    const res = await this.rawRequest<{ trailingStopsEnabled?: boolean }>('PUT', '/api/v1/session', {
      body: { accountId },
    });
    return res.data;
  }

  async getAccounts(): Promise<BrokerAccount[]> {
    const res = await this.rawRequest<{ accounts?: Array<Record<string, unknown>> }>('GET', '/api/v1/accounts');
    const raw = Array.isArray(res.data.accounts) ? res.data.accounts : [];
    return raw.map((acc) => {
      const bal = (acc.balance as Record<string, unknown> | undefined) ?? {};
      return {
        accountId: String(acc.accountId ?? ''),
        accountName: String(acc.accountName ?? 'Trading Account'),
        accountType: String(acc.accountType ?? 'CFD'),
        preferred: Boolean(acc.preferred),
        currency: String(acc.currency ?? 'USD'),
        symbol: String(acc.symbol ?? '$'),
        status: String(acc.status ?? 'ENABLED'),
        balance: {
          balance: parseNumber(bal.balance) ?? 0,
          deposit: parseNumber(bal.deposit) ?? 0,
          profitLoss: parseNumber(bal.profitLoss) ?? 0,
          available: parseNumber(bal.available) ?? 0,
        },
      };
    });
  }

  async getAccountPreferences(): Promise<AccountPreferences> {
    const res = await this.rawRequest<AccountPreferences>('GET', '/api/v1/accounts/preferences');
    return res.data;
  }

  async getMarketNavigation(nodeId?: string): Promise<{ nodes: MarketNode[]; markets: MarketInstrument[] }> {
    const path = nodeId ? `/api/v1/marketnavigation/${encodeURIComponent(nodeId)}` : '/api/v1/marketnavigation';
    const res = await this.rawRequest<{
      nodes?: Array<{ id: string; name: string }>;
      markets?: Array<Record<string, unknown>>;
    }>('GET', path);

    return {
      nodes: Array.isArray(res.data.nodes) ? res.data.nodes : [],
      markets: Array.isArray(res.data.markets) ? res.data.markets.map((m) => mapInstrumentFromApi(m)) : [],
    };
  }

  async searchMarkets(params: { searchTerm?: string; epics?: string[] }): Promise<MarketInstrument[]> {
    const qs = new URLSearchParams();
    if (params.searchTerm) qs.set('searchTerm', params.searchTerm);
    if (params.epics && params.epics.length > 0) qs.set('epics', params.epics.slice(0, 50).join(','));
    const query = qs.toString();
    const res = await this.rawRequest<{ markets?: Array<Record<string, unknown>> }>(
      'GET',
      `/api/v1/markets${query ? `?${query}` : ''}`,
    );
    const list = Array.isArray(res.data.markets) ? res.data.markets : [];
    return list.map((m) => mapInstrumentFromApi(m));
  }

  async getMarketDetails(epic: string): Promise<MarketInstrument> {
    const res = await this.rawRequest<Record<string, unknown>>('GET', `/api/v1/markets/${encodeURIComponent(epic)}`);
    return mapInstrumentFromApi({}, res.data);
  }

  async getPrices(
    epic: string,
    resolution: ChartResolution,
    max = 300,
    from?: string,
    to?: string,
  ): Promise<OhlcCandle[]> {
    const qs = new URLSearchParams();
    qs.set('resolution', resolution);
    qs.set('max', String(Math.min(1000, Math.max(1, max))));
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);

    const res = await this.rawRequest<{ prices?: Array<Record<string, unknown>> }>(
      'GET',
      `/api/v1/prices/${encodeURIComponent(epic)}?${qs.toString()}`,
    );

    const rawPrices = Array.isArray(res.data.prices) ? res.data.prices : [];
    const candles: OhlcCandle[] = [];

    for (const p of rawPrices) {
      const time = parseTimestampSec(p.snapshotTimeUTC ?? p.snapshotTime);
      const openObj = p.openPrice as Record<string, unknown> | undefined;
      const highObj = p.highPrice as Record<string, unknown> | undefined;
      const lowObj = p.lowPrice as Record<string, unknown> | undefined;
      const closeObj = p.closePrice as Record<string, unknown> | undefined;

      const open = parseNumber(openObj?.bid) ?? parseNumber(openObj?.ask);
      const high = parseNumber(highObj?.bid) ?? parseNumber(highObj?.ask);
      const low = parseNumber(lowObj?.bid) ?? parseNumber(lowObj?.ask);
      const close = parseNumber(closeObj?.bid) ?? parseNumber(closeObj?.ask);

      if (time && open !== undefined && high !== undefined && low !== undefined && close !== undefined) {
        candles.push({
          time,
          open,
          high,
          low,
          close,
          volume: parseNumber(p.lastTradedVolume) ?? 0,
        });
      }
    }

    candles.sort((a, b) => a.time - b.time);
    // Deduplicate identical timestamps
    const deduped: OhlcCandle[] = [];
    for (const c of candles) {
      if (deduped.length > 0 && deduped[deduped.length - 1].time === c.time) {
        deduped[deduped.length - 1] = c;
      } else {
        deduped.push(c);
      }
    }
    return deduped;
  }

  async getPositions(): Promise<PositionRecord[]> {
    const res = await this.rawRequest<{ positions?: Array<Record<string, unknown>> }>('GET', '/api/v1/positions');
    const raw = Array.isArray(res.data.positions) ? res.data.positions : [];
    return raw.map((item) => {
      const pos = (item.position as Record<string, unknown> | undefined) ?? {};
      const mkt = (item.market as Record<string, unknown> | undefined) ?? {};
      return {
        dealId: String(pos.dealId ?? ''),
        dealReference: pos.dealReference ? String(pos.dealReference) : undefined,
        epic: String(mkt.epic ?? ''),
        instrumentName: String(mkt.instrumentName ?? mkt.epic ?? ''),
        instrumentType: String(mkt.instrumentType ?? 'CFD'),
        direction: (String(pos.direction ?? 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as OrderDirection,
        size: parseNumber(pos.size) ?? 0,
        level: parseNumber(pos.level) ?? 0,
        bid: parseNumber(mkt.bid),
        offer: parseNumber(mkt.offer),
        upl: parseNumber(pos.upl),
        currency: String(pos.currency ?? 'USD'),
        stopLevel: parseNumber(pos.stopLevel),
        profitLevel: parseNumber(pos.profitLevel),
        guaranteedStop: Boolean(pos.guaranteedStop),
        trailingStop: Boolean(pos.trailingStop),
        createdDateUTC: String(pos.createdDateUTC ?? ''),
        marketStatus: String(mkt.marketStatus ?? 'UNKNOWN'),
      };
    });
  }

  async openPosition(input: OpenPositionInput): Promise<{ dealReference: string }> {
    const body: Record<string, unknown> = {
      epic: input.epic,
      direction: input.direction,
      size: input.size,
    };
    if (input.stopLevel !== undefined) body.stopLevel = input.stopLevel;
    if (input.profitLevel !== undefined) body.profitLevel = input.profitLevel;
    if (input.guaranteedStop !== undefined) body.guaranteedStop = input.guaranteedStop;
    if (input.trailingStop !== undefined) body.trailingStop = input.trailingStop;
    if (input.stopDistance !== undefined) body.stopDistance = input.stopDistance;

    const res = await this.rawRequest<{ dealReference: string }>('POST', '/api/v1/positions', {
      body,
      isExecution: true,
    });
    return res.data;
  }

  async modifyPosition(
    dealId: string,
    updates: {
      stopLevel?: number | null;
      profitLevel?: number | null;
      guaranteedStop?: boolean;
      trailingStop?: boolean;
      stopDistance?: number;
    },
  ): Promise<{ dealReference: string }> {
    const body: Record<string, unknown> = {};
    if (updates.stopLevel !== undefined) body.stopLevel = updates.stopLevel;
    if (updates.profitLevel !== undefined) body.profitLevel = updates.profitLevel;
    if (updates.guaranteedStop !== undefined) body.guaranteedStop = updates.guaranteedStop;
    if (updates.trailingStop !== undefined) body.trailingStop = updates.trailingStop;
    if (updates.stopDistance !== undefined) body.stopDistance = updates.stopDistance;

    const res = await this.rawRequest<{ dealReference: string }>(
      'PUT',
      `/api/v1/positions/${encodeURIComponent(dealId)}`,
      { body, isExecution: true },
    );
    return res.data;
  }

  async closePosition(dealId: string): Promise<{ dealReference: string }> {
    const res = await this.rawRequest<{ dealReference: string }>(
      'DELETE',
      `/api/v1/positions/${encodeURIComponent(dealId)}`,
      { isExecution: true },
    );
    return res.data;
  }

  async getWorkingOrders(): Promise<WorkingOrderRecord[]> {
    const res = await this.rawRequest<{ workingOrders?: Array<Record<string, unknown>> }>(
      'GET',
      '/api/v1/workingorders',
    );
    const raw = Array.isArray(res.data.workingOrders) ? res.data.workingOrders : [];
    return raw.map((item) => {
      const wo = (item.workingOrderData as Record<string, unknown> | undefined) ?? {};
      const mkt = (item.marketData as Record<string, unknown> | undefined) ?? {};
      return {
        dealId: String(wo.dealId ?? ''),
        epic: String(wo.epic ?? mkt.epic ?? ''),
        instrumentName: String(mkt.instrumentName ?? wo.epic ?? ''),
        direction: (String(wo.direction ?? 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as OrderDirection,
        orderSize: parseNumber(wo.orderSize) ?? 0,
        orderLevel: parseNumber(wo.orderLevel) ?? 0,
        type: (String(wo.type ?? 'LIMIT').toUpperCase() === 'STOP' ? 'STOP' : 'LIMIT') as WorkingOrderType,
        timeInForce: wo.timeInForce ? String(wo.timeInForce) : undefined,
        goodTillDate: wo.goodTillDate ? String(wo.goodTillDate) : undefined,
        stopLevel: parseNumber(wo.stopLevel),
        profitLevel: parseNumber(wo.profitLevel),
        guaranteedStop: Boolean(wo.guaranteedStop),
        currency: String(wo.currencyCode ?? 'USD'),
        createdDateUTC: String(wo.createdDateUTC ?? ''),
      };
    });
  }

  async createWorkingOrder(input: CreateWorkingOrderInput): Promise<{ dealReference: string }> {
    const body: Record<string, unknown> = {
      epic: input.epic,
      direction: input.direction,
      size: input.size,
      level: input.level,
      type: input.type,
      timeInForce: input.timeInForce ?? 'GOOD_TILL_CANCELLED',
    };
    if (input.goodTillDate) body.goodTillDate = input.goodTillDate;
    if (input.stopLevel !== undefined) body.stopLevel = input.stopLevel;
    if (input.profitLevel !== undefined) body.profitLevel = input.profitLevel;
    if (input.guaranteedStop !== undefined) body.guaranteedStop = input.guaranteedStop;

    const res = await this.rawRequest<{ dealReference: string }>('POST', '/api/v1/workingorders', {
      body,
      isExecution: true,
    });
    return res.data;
  }

  async modifyWorkingOrder(
    dealId: string,
    updates: { level?: number; stopLevel?: number | null; profitLevel?: number | null; goodTillDate?: string },
  ): Promise<{ dealReference: string }> {
    const res = await this.rawRequest<{ dealReference: string }>(
      'PUT',
      `/api/v1/workingorders/${encodeURIComponent(dealId)}`,
      { body: updates, isExecution: true },
    );
    return res.data;
  }

  async cancelWorkingOrder(dealId: string): Promise<{ dealReference: string }> {
    const res = await this.rawRequest<{ dealReference: string }>(
      'DELETE',
      `/api/v1/workingorders/${encodeURIComponent(dealId)}`,
      { isExecution: true },
    );
    return res.data;
  }

  async confirmDeal(dealReference: string, maxAttempts = 5): Promise<DealConfirmResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await this.rawRequest<DealConfirmResult>(
          'GET',
          `/api/v1/confirms/${encodeURIComponent(dealReference)}`,
        );
        if (res.data && res.data.dealStatus) {
          return res.data;
        }
      } catch (err) {
        lastError = err;
        // Authoritative 400/401/403 from broker doesn't need extra retries
        if (err instanceof CapitalApiError && err.status >= 400 && err.status < 404) {
          throw err;
        }
      }
      if (attempt + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
    if (lastError instanceof CapitalApiError && lastError.status < 500 && lastError.status !== 404) {
      throw lastError;
    }
    const detail = lastError instanceof Error ? `: ${lastError.message}` : '';
    throw new CapitalApiError(
      `Deal confirmation unresolved for ${dealReference}${detail}`,
      504,
      'CONFIRMATION_UNRESOLVED',
    );
  }

  async getActivityHistory(from?: string, to?: string): Promise<ActivityItem[]> {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const query = qs.toString();
    const res = await this.rawRequest<{ activities?: ActivityItem[] }>(
      'GET',
      `/api/v1/history/activity${query ? `?${query}` : ''}`,
    );
    return Array.isArray(res.data.activities) ? res.data.activities : [];
  }

  async getTransactionHistory(from?: string, to?: string): Promise<TransactionItem[]> {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const query = qs.toString();
    const res = await this.rawRequest<{ transactions?: TransactionItem[] }>(
      'GET',
      `/api/v1/history/transactions${query ? `?${query}` : ''}`,
    );
    return Array.isArray(res.data.transactions) ? res.data.transactions : [];
  }

  async getClientSentiment(marketIds: string[]): Promise<ClientSentiment[]> {
    if (marketIds.length === 0) return [];
    const qs = new URLSearchParams();
    qs.set('marketIds', marketIds.slice(0, 40).join(','));
    const res = await this.rawRequest<{ clientSentiments?: ClientSentiment[] }>(
      'GET',
      `/api/v1/clientsentiment?${qs.toString()}`,
    );
    return Array.isArray(res.data.clientSentiments) ? res.data.clientSentiments : [];
  }

  async getWatchlists(): Promise<Array<{ id: string; name: string; epics?: string[] }>> {
    const res = await this.rawRequest<{ watchlists?: Array<{ id: string; name: string }> }>(
      'GET',
      '/api/v1/watchlists',
    );
    return Array.isArray(res.data.watchlists) ? res.data.watchlists : [];
  }
}

export interface StreamHandlers {
  onStatusChange: (connected: boolean) => void;
  onQuote: (quote: LiveQuote) => void;
  onOhlc: (epic: string, resolution: ChartResolution, candle: OhlcCandle) => void;
}

export class CapitalStreamClient {
  private ws: WebSocket | null = null;
  private cst: string;
  private securityToken: string;
  private readonly handlers: StreamHandlers;
  private readonly disableSocket: boolean;
  private quoteEpics: string[] = [];
  private ohlcPairs: Array<{ epic: string; resolution: ChartResolution }> = [];
  private pingTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private correlationSeq = 1;
  private intentionallyClosed = false;

  constructor(
    cst: string,
    securityToken: string,
    handlers: StreamHandlers,
    options?: { disableSocket?: boolean },
  ) {
    this.cst = cst;
    this.securityToken = securityToken;
    this.handlers = handlers;
    this.disableSocket = Boolean(options?.disableSocket);
  }

  updateTokens(cst: string, securityToken: string) {
    this.cst = cst;
    this.securityToken = securityToken;
    this.reconnect();
  }

  connect() {
    this.intentionallyClosed = false;
    this.cleanupSocket();

    if (this.disableSocket) {
      return;
    }

    const ws = new WebSocket(CAPITAL_WS_URL);
    this.ws = ws;

    ws.on('open', () => {
      this.handlers.onStatusChange(true);
      this.resubscribeAll();

      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this.sendJson({
          destination: 'ping',
          correlationId: String(this.correlationSeq++),
          cst: this.cst,
          securityToken: this.securityToken,
        });
      }, 240_000); // 4 minutes (< 10-minute Capital.com limit)
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        this.handleMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('close', () => {
      this.handlers.onStatusChange(false);
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.intentionallyClosed) {
        this.scheduleReconnect();
      }
    });

    ws.on('error', () => {
      this.handlers.onStatusChange(false);
    });
  }

  reconnect() {
    this.cleanupSocket();
    this.connect();
  }

  close() {
    this.intentionallyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupSocket();
    this.handlers.onStatusChange(false);
  }

  setQuoteSubscriptions(epics: string[]) {
    const capped = Array.from(new Set(epics)).slice(0, 40);
    const removed = this.quoteEpics.filter((e) => !capped.includes(e));
    const added = capped.filter((e) => !this.quoteEpics.includes(e));
    this.quoteEpics = capped;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (removed.length > 0) {
        this.sendJson({
          destination: 'marketData.unsubscribe',
          correlationId: String(this.correlationSeq++),
          cst: this.cst,
          securityToken: this.securityToken,
          payload: { epics: removed },
        });
      }
      if (added.length > 0) {
        this.sendJson({
          destination: 'marketData.subscribe',
          correlationId: String(this.correlationSeq++),
          cst: this.cst,
          securityToken: this.securityToken,
          payload: { epics: added },
        });
      }
    }
  }

  setOhlcSubscriptions(pairs: Array<{ epic: string; resolution: ChartResolution }>) {
    const uniqueKey = (p: { epic: string; resolution: ChartResolution }) => `${p.epic}::${p.resolution}`;
    const deduped = Array.from(new Map(pairs.map((p) => [uniqueKey(p), p])).values()).slice(0, 40);

    const prevKeys = new Set(this.ohlcPairs.map(uniqueKey));
    const nextKeys = new Set(deduped.map(uniqueKey));

    const toUnsub = this.ohlcPairs.filter((p) => !nextKeys.has(uniqueKey(p)));
    const toSub = deduped.filter((p) => !prevKeys.has(uniqueKey(p)));
    this.ohlcPairs = deduped;

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      if (toUnsub.length > 0) {
        const byRes = new Map<ChartResolution, string[]>();
        for (const p of toUnsub) {
          const list = byRes.get(p.resolution) ?? [];
          list.push(p.epic);
          byRes.set(p.resolution, list);
        }
        for (const [resolution, epics] of byRes) {
          this.sendJson({
            destination: 'OHLCMarketData.unsubscribe',
            correlationId: String(this.correlationSeq++),
            cst: this.cst,
            securityToken: this.securityToken,
            payload: { epics, resolutions: [resolution], type: 'classic' },
          });
        }
      }
      if (toSub.length > 0) {
        const byRes = new Map<ChartResolution, string[]>();
        for (const p of toSub) {
          const list = byRes.get(p.resolution) ?? [];
          list.push(p.epic);
          byRes.set(p.resolution, list);
        }
        for (const [resolution, epics] of byRes) {
          this.sendJson({
            destination: 'OHLCMarketData.subscribe',
            correlationId: String(this.correlationSeq++),
            cst: this.cst,
            securityToken: this.securityToken,
            payload: { epics, resolutions: [resolution], type: 'classic' },
          });
        }
      }
    }
  }

  private resubscribeAll() {
    if (this.quoteEpics.length > 0) {
      this.sendJson({
        destination: 'marketData.subscribe',
        correlationId: String(this.correlationSeq++),
        cst: this.cst,
        securityToken: this.securityToken,
        payload: { epics: this.quoteEpics },
      });
    }
    if (this.ohlcPairs.length > 0) {
      const byRes = new Map<ChartResolution, string[]>();
      for (const p of this.ohlcPairs) {
        const list = byRes.get(p.resolution) ?? [];
        list.push(p.epic);
        byRes.set(p.resolution, list);
      }
      for (const [resolution, epics] of byRes) {
        this.sendJson({
          destination: 'OHLCMarketData.subscribe',
          correlationId: String(this.correlationSeq++),
          cst: this.cst,
          securityToken: this.securityToken,
          payload: { epics, resolutions: [resolution], type: 'classic' },
        });
      }
    }
  }

  private handleMessage(msg: Record<string, unknown>) {
    const dest = String(msg.destination ?? '');
    const payload = (msg.payload as Record<string, unknown> | undefined) ?? {};

    if (dest === 'quote') {
      const epic = String(payload.epic ?? '');
      const bid = parseNumber(payload.bid);
      const ofr = parseNumber(payload.ofr ?? payload.offer ?? payload.ask);
      if (!epic || bid === undefined || ofr === undefined) return;

      const spread = Math.max(0, ofr - bid);
      const mid = (ofr + bid) / 2;
      const spreadPct = mid > 0 ? (spread / mid) * 100 : 0;
      const rawTs = parseNumber(payload.timestamp) ?? Date.now();
      const tsMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;

      this.handlers.onQuote({
        epic,
        bid,
        offer: ofr,
        spread,
        spreadPct,
        bidQty: parseNumber(payload.bidQty),
        offerQty: parseNumber(payload.ofrQty),
        timestamp: tsMs,
        receivedAt: Date.now(),
        productType: payload.productType ? String(payload.productType) : undefined,
      });
      return;
    }

    if (dest === 'ohlc.event') {
      const epic = String(payload.epic ?? '');
      const resolution = String(payload.resolution ?? '') as ChartResolution;
      const priceType = String(payload.priceType ?? 'bid').toLowerCase();
      if (!epic || !resolution || (priceType && priceType !== 'bid')) return;

      const time = parseTimestampSec(payload.t ?? payload.timestamp);
      const open = parseNumber(payload.o);
      const high = parseNumber(payload.h);
      const low = parseNumber(payload.l);
      const close = parseNumber(payload.c);
      if (time && open !== undefined && high !== undefined && low !== undefined && close !== undefined) {
        this.handlers.onOhlc(epic, resolution, {
          time,
          open,
          high,
          low,
          close,
          volume: parseNumber(payload.v) ?? 0,
        });
      }
    }
  }

  private sendJson(obj: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.intentionallyClosed) {
        this.connect();
      }
    }, 3000);
  }

  private cleanupSocket() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      this.ws.removeAllListeners();
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
