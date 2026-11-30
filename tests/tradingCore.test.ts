import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { CapitalApiError, CapitalRestClient } from '../server/capitalClient.ts';
import {
  computeIndicatorSnapshot,
  evaluateStrategy,
} from '../server/indicators.ts';
import { classifyMarketRegime } from '../server/marketIntelligence.ts';
import {
  evaluateOrchestratorGate,
  runStrategyBacktest,
} from '../server/strategyOrchestrator.ts';
import { evaluatePositionLifecycle } from '../server/tradeLifecycle.ts';
import { TradingSession } from '../server/tradingCore.ts';
import type { OhlcCandle, StrategyConfig } from '../src/types/trading.ts';

interface StubBrokerState {
  marketStatus: string;
  minDealSize: number;
  stopLimitEligible: boolean;
  bid: number;
  offer: number;
  positions: Array<{
    dealId: string;
    dealReference: string;
    epic: string;
    direction: 'BUY' | 'SELL';
    size: number;
    level: number;
    upl: number;
    stopLevel?: number;
    profitLevel?: number;
  }>;
  workingOrders: Array<{
    dealId: string;
    epic: string;
    direction: 'BUY' | 'SELL';
    orderSize: number;
    orderLevel: number;
    type: 'LIMIT' | 'STOP';
  }>;
  confirms: Map<string, { dealStatus: string; dealId: string; epic: string; reason?: string }>;
  postPositionCalls: number;
  putPositionCalls: number;
  deletePositionCalls: number;
  postWorkingOrderCalls: number;
  postPositionBehavior: 'accept' | 'timeout' | 'reject400';
  confirmBehavior: 'accept' | 'unresolved' | 'reject';
}

function createStubState(overrides?: Partial<StubBrokerState>): StubBrokerState {
  return {
    marketStatus: 'TRADEABLE',
    minDealSize: 0.01,
    stopLimitEligible: true,
    bid: 95000,
    offer: 95020,
    positions: [],
    workingOrders: [],
    confirms: new Map(),
    postPositionCalls: 0,
    putPositionCalls: 0,
    deletePositionCalls: 0,
    postWorkingOrderCalls: 0,
    postPositionBehavior: 'accept',
    confirmBehavior: 'accept',
    ...overrides,
  };
}

function createMockCapitalFetch(state: StubBrokerState): typeof fetch {
  let seq = 100;
  return (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;

    const json = (data: unknown, status = 200, extraHeaders?: Record<string, string>) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', ...(extraHeaders ?? {}) },
      });

    if (url.pathname === '/api/v1/session/encryptionKey' && method === 'GET') {
      const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
      const der = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
      return json({ encryptionKey: der.toString('base64'), timeStamp: Date.now() });
    }

    if (url.pathname === '/api/v1/session' && method === 'POST') {
      return json(
        {
          currentAccountId: 'ACC-DEMO-1',
          currencyIsoCode: 'USD',
          accounts: [
            {
              accountId: 'ACC-DEMO-1',
              accountName: 'DEMO CFD',
              accountType: 'CFD',
              preferred: true,
              currency: 'USD',
              symbol: '$',
              status: 'ENABLED',
              balance: { balance: 10000, deposit: 10000, profitLoss: 0, available: 10000 },
            },
          ],
        },
        200,
        { cst: 'test-cst-token', 'x-security-token': 'test-sec-token' },
      );
    }

    if (url.pathname === '/api/v1/accounts' && method === 'GET') {
      return json({
        accounts: [
          {
            accountId: 'ACC-DEMO-1',
            accountName: 'DEMO CFD',
            accountType: 'CFD',
            preferred: true,
            currency: 'USD',
            symbol: '$',
            status: 'ENABLED',
            balance: { balance: 10000, deposit: 10000, profitLoss: 0, available: 10000 },
          },
        ],
      });
    }

    if (url.pathname === '/api/v1/markets' && method === 'GET') {
      return json({
        markets: [
          {
            epic: 'BTCUSD',
            instrumentName: 'Bitcoin / USD',
            instrumentType: 'CRYPTOCURRENCIES',
            marketStatus: state.marketStatus,
            bid: state.bid,
            offer: state.offer,
            stopLimitEligible: state.stopLimitEligible,
          },
        ],
      });
    }

    if (url.pathname.startsWith('/api/v1/markets/') && method === 'GET') {
      const epic = decodeURIComponent(url.pathname.replace('/api/v1/markets/', ''));
      return json({
        instrument: {
          epic,
          name: epic === 'BTCUSD' ? 'Bitcoin / USD' : epic,
          type: state.stopLimitEligible ? 'CRYPTOCURRENCIES' : 'SHARES',
          currency: 'USD',
          lotSize: 1,
          guaranteedStopAllowed: true,
          trailingStopAllowed: true,
        },
        snapshot: {
          marketStatus: state.marketStatus,
          bid: state.bid,
          offer: state.offer,
        },
        dealingRules: {
          minDealSize: { value: state.minDealSize },
          maxDealSize: { value: 50 },
        },
      });
    }

    if (url.pathname.startsWith('/api/v1/prices/') && method === 'GET') {
      const base = Math.floor(Date.now() / 1000) - 900 * 60;
      const prices = Array.from({ length: 60 }, (_, idx) => {
        const px = 94800 + idx * 5;
        return {
          snapshotTimeUTC: new Date((base + idx * 900) * 1000).toISOString(),
          openPrice: { bid: px - 2, ask: px + 18 },
          highPrice: { bid: px + 10, ask: px + 30 },
          lowPrice: { bid: px - 10, ask: px + 10 },
          closePrice: { bid: px, ask: px + 20 },
          lastTradedVolume: 12,
        };
      });
      return json({ prices });
    }

    if (url.pathname === '/api/v1/positions' && method === 'GET') {
      return json({
        positions: state.positions.map((p) => ({
          position: {
            dealId: p.dealId,
            dealReference: p.dealReference,
            direction: p.direction,
            size: p.size,
            level: p.level,
            upl: p.upl,
            stopLevel: p.stopLevel,
            profitLevel: p.profitLevel,
            currency: 'USD',
            createdDateUTC: new Date().toISOString(),
          },
          market: {
            epic: p.epic,
            instrumentName: p.epic,
            instrumentType: 'CRYPTOCURRENCIES',
            bid: state.bid,
            offer: state.offer,
            marketStatus: state.marketStatus,
          },
        })),
      });
    }

    if (url.pathname === '/api/v1/positions' && method === 'POST') {
      state.postPositionCalls += 1;
      if (state.postPositionBehavior === 'timeout') {
        throw new Error('network timeout during POST /positions');
      }
      if (state.postPositionBehavior === 'reject400') {
        return json({ errorCode: 'error.invalid.size' }, 400);
      }
      seq += 1;
      const dealReference = `REF-${seq}`;
      const dealId = `DEAL-${seq}`;
      if (state.confirmBehavior === 'accept') {
        state.positions.push({
          dealId,
          dealReference,
          epic: body.epic,
          direction: body.direction,
          size: body.size,
          level: body.direction === 'BUY' ? state.offer : state.bid,
          upl: 0,
          stopLevel: body.stopLevel,
          profitLevel: body.profitLevel,
        });
      }
      state.confirms.set(dealReference, {
        dealStatus: state.confirmBehavior === 'reject' ? 'REJECTED' : 'ACCEPTED',
        dealId,
        epic: body.epic,
        reason: state.confirmBehavior === 'reject' ? 'INSUFFICIENT_FUNDS' : undefined,
      });
      return json({ dealReference });
    }

    if (url.pathname.startsWith('/api/v1/positions/') && method === 'PUT') {
      state.putPositionCalls += 1;
      const dealId = decodeURIComponent(url.pathname.replace('/api/v1/positions/', ''));
      seq += 1;
      const dealReference = `MOD-REF-${seq}`;
      const pos = state.positions.find((p) => p.dealId === dealId);
      if (pos) {
        if (body.stopLevel !== undefined && body.stopLevel !== null) pos.stopLevel = body.stopLevel;
        if (body.profitLevel !== undefined && body.profitLevel !== null) pos.profitLevel = body.profitLevel;
      }
      state.confirms.set(dealReference, {
        dealStatus: 'ACCEPTED',
        dealId,
        epic: pos?.epic ?? 'BTCUSD',
      });
      return json({ dealReference });
    }

    if (url.pathname.startsWith('/api/v1/positions/') && method === 'DELETE') {
      state.deletePositionCalls += 1;
      const dealId = decodeURIComponent(url.pathname.replace('/api/v1/positions/', ''));
      seq += 1;
      const dealReference = `CLOSE-REF-${seq}`;
      state.positions = state.positions.filter((p) => p.dealId !== dealId);
      state.confirms.set(dealReference, {
        dealStatus: 'ACCEPTED',
        dealId,
        epic: 'BTCUSD',
      });
      return json({ dealReference });
    }

    if (url.pathname === '/api/v1/workingorders' && method === 'GET') {
      return json({
        workingOrders: state.workingOrders.map((w) => ({
          workingOrderData: {
            dealId: w.dealId,
            epic: w.epic,
            direction: w.direction,
            orderSize: w.orderSize,
            orderLevel: w.orderLevel,
            type: w.type,
            currencyCode: 'USD',
            createdDateUTC: new Date().toISOString(),
          },
          marketData: {
            epic: w.epic,
            instrumentName: w.epic,
          },
        })),
      });
    }

    if (url.pathname === '/api/v1/workingorders' && method === 'POST') {
      state.postWorkingOrderCalls += 1;
      seq += 1;
      const dealReference = `WO-REF-${seq}`;
      const dealId = `WO-DEAL-${seq}`;
      state.workingOrders.push({
        dealId,
        epic: body.epic,
        direction: body.direction,
        orderSize: body.size,
        orderLevel: body.level,
        type: body.type,
      });
      state.confirms.set(dealReference, {
        dealStatus: 'ACCEPTED',
        dealId,
        epic: body.epic,
      });
      return json({ dealReference });
    }

    if (url.pathname.startsWith('/api/v1/workingorders/') && method === 'DELETE') {
      const dealId = decodeURIComponent(url.pathname.replace('/api/v1/workingorders/', ''));
      seq += 1;
      const dealReference = `WO-CANCEL-${seq}`;
      state.workingOrders = state.workingOrders.filter((w) => w.dealId !== dealId);
      state.confirms.set(dealReference, {
        dealStatus: 'ACCEPTED',
        dealId,
        epic: 'BTCUSD',
      });
      return json({ dealReference });
    }

    if (url.pathname.startsWith('/api/v1/confirms/') && method === 'GET') {
      if (state.confirmBehavior === 'unresolved') {
        return json({ errorCode: 'error.not.found' }, 404);
      }
      const dealReference = decodeURIComponent(url.pathname.replace('/api/v1/confirms/', ''));
      const entry = state.confirms.get(dealReference);
      if (!entry) return json({ errorCode: 'error.not.found' }, 404);
      return json({
        date: new Date().toISOString(),
        status: 'OPEN',
        dealStatus: entry.dealStatus,
        reason: entry.reason,
        epic: entry.epic,
        dealReference,
        dealId: entry.dealId,
        affectedDeals: [{ dealId: entry.dealId, status: 'OPENED' }],
      });
    }

    if (url.pathname === '/api/v1/clientsentiment' && method === 'GET') {
      return json({ clientSentiments: [] });
    }

    if (url.pathname === '/api/v1/session' && method === 'DELETE') {
      return json({ status: 'OK' });
    }

    return json({ errorCode: 'not.found' }, 404);
  }) as typeof fetch;
}

async function buildTestSession(
  state: StubBrokerState,
  environment: 'demo' | 'live' = 'demo',
): Promise<TradingSession> {
  const fetchImpl = createMockCapitalFetch(state);
  const rest = new CapitalRestClient(environment, { fetchImpl });
  const auth = await rest.authenticate('dummy-key', 'user@example.com', 'dummy-pass');
  const session = new TradingSession(
    'test-session-token',
    rest,
    auth,
    { hedgingMode: false },
    new Date().toISOString(),
    12,
    { disableSocket: true, disableBackgroundTimers: true },
  );
  await session.initialize();
  session.handleStreamStatusChange(true);
  session.handleIncomingQuote({
    epic: 'BTCUSD',
    bid: state.bid,
    offer: state.offer,
    spread: state.offer - state.bid,
    spreadPct: ((state.offer - state.bid) / state.bid) * 100,
    timestamp: Date.now(),
    receivedAt: Date.now(),
    productType: 'CRYPTOCURRENCIES',
  });
  return session;
}

test('Indicator engine produces EMA crossover BUY signal on upward cross', () => {
  const baseTs = 1700000000;
  // Flat/declining closes followed by sharp upward turn on last bar
  const closes = [
    100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
    99, 98, 97, 96, 95, 94, 93, 92, 91, 90,
    89, 88, 87, 86, 85, 84, 83, 82, 81, 80,
    82, 86, 92, 100, 110,
  ];
  const candles: OhlcCandle[] = closes.map((c, i) => ({
    time: baseTs + i * 60,
    open: c - 0.5,
    high: c + 1,
    low: c - 1,
    close: c,
    volume: 10,
  }));

  const strat: StrategyConfig = {
    id: 's1',
    name: 'Test EMA',
    template: 'EMA_CROSSOVER',
    epic: 'BTCUSD',
    resolution: 'MINUTE',
    orderSize: 0.01,
    maxCapitalExposure: 5000,
    enabled: true,
    armed: false,
    parameters: {
      fastPeriod: 3,
      slowPeriod: 10,
      rsiPeriod: 14,
      rsiOversold: 30,
      rsiOverbought: 70,
      atrPeriod: 14,
      breakoutLookback: 10,
      atrMultiplier: 1.5,
      macdSignalPeriod: 9,
      stopDistancePct: 1,
      takeProfitPct: 2,
    },
    lastIndicator: null,
    lastSignal: null,
    lastEvaluatedAt: null,
    lastOrderAt: null,
    ordersSubmittedCount: 0,
  };

  // Find at least one bar near the turn that generates BUY crossover
  let sawBuy = false;
  for (let end = 31; end <= candles.length; end++) {
    const res = evaluateStrategy(strat, candles.slice(0, end));
    if (res?.direction === 'BUY') sawBuy = true;
  }
  assert.equal(sawBuy, true);
});

test('CapitalRestClient authenticates via RSA encryption key and fails fast on 401 invalid API key', async () => {
  const errFetch = (async () =>
    new Response(JSON.stringify({ errorCode: 'error.invalid.api.key' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const client = new CapitalRestClient('demo', { fetchImpl: errFetch });
  await assert.rejects(
    () => client.authenticate('bad-key', 'user@example.com', 'pass'),
    (err: unknown) => err instanceof CapitalApiError && err.errorCode === 'error.invalid.api.key',
  );
});

test('DEMO Market Order -> Risk -> OMS -> Confirm -> Position -> Close -> Reconcile succeeds', async () => {
  const state = createStubState();
  const session = await buildTestSession(state, 'demo');

  const ord = await session.submitManualMarketOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
    stopLevel: 94000,
    profitLevel: 96500,
  });

  assert.equal(ord.state, 'CONFIRMED');
  assert.ok(ord.dealReference?.startsWith('REF-'));
  assert.ok(ord.dealId?.startsWith('DEAL-'));
  assert.equal(state.postPositionCalls, 1);

  const snap = session.getSnapshot();
  assert.equal(snap.positions.length, 1);
  assert.equal(snap.reconciliation?.inSync, true);
  assert.equal(snap.riskAudits[0]?.approved, true);

  const closeRes = await session.closePosition(ord.dealId!);
  assert.equal(closeRes.status, 'ACCEPTED');
  assert.equal(session.getSnapshot().positions.length, 0);
  assert.equal(session.getSnapshot().orderLedger[0]?.action, 'CLOSE');
  assert.equal(session.getSnapshot().orderLedger[0]?.state, 'CONFIRMED');
  await session.destroy();
});

test('DEMO Working Order (LIMIT) creation and cancellation via OMS & confirmation', async () => {
  const state = createStubState();
  const session = await buildTestSession(state, 'demo');

  const woOrder = await session.submitWorkingOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
    level: 93000,
    type: 'LIMIT',
  });

  assert.equal(woOrder.state, 'CONFIRMED');
  assert.equal(session.getSnapshot().workingOrders.length, 1);

  const cancelRes = await session.cancelWorkingOrder(woOrder.dealId!);
  assert.equal(cancelRes.status, 'ACCEPTED');
  assert.equal(session.getSnapshot().workingOrders.length, 0);
  assert.equal(session.getSnapshot().orderLedger[0]?.action, 'CANCEL');
  await session.destroy();
});

test('Mandatory Failure Tests: Stale quote, disconnected WS, Kill Switch, risk limits, invalid params', async () => {
  const state = createStubState();
  const session = await buildTestSession(state, 'demo');

  // 1. Stale quote blocks order even when WS connected
  session.handleIncomingQuote({
    epic: 'BTCUSD',
    bid: 95000,
    offer: 95020,
    spread: 20,
    spreadPct: 0.02,
    timestamp: Date.now() - 60000,
    receivedAt: Date.now() - 60000,
  });
  const staleOrd = await session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 });
  assert.equal(staleOrd.state, 'REJECTED');
  assert.match(staleOrd.reason ?? '', /stale/i);

  // Refresh quote, test disconnected WS
  session.handleIncomingQuote({
    epic: 'BTCUSD',
    bid: 95000,
    offer: 95020,
    spread: 20,
    spreadPct: 0.02,
    timestamp: Date.now(),
    receivedAt: Date.now(),
  });
  session.handleStreamStatusChange(false);
  const discOrd = await session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 });
  assert.equal(discOrd.state, 'REJECTED');
  assert.match(discOrd.reason ?? '', /disconnected/i);

  // Reconnect WS, test Kill Switch
  session.handleStreamStatusChange(true);
  session.triggerKillSwitch(true);
  const killOrd = await session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 });
  assert.equal(killOrd.state, 'REJECTED');
  assert.match(killOrd.reason ?? '', /Kill Switch/i);
  session.triggerKillSwitch(false);

  // 4. Risk-limit violation (gross exposure > maxGrossExposure)
  session.updateRiskPolicy({ maxGrossExposure: 500 });
  const expOrd = await session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 });
  assert.equal(expOrd.state, 'REJECTED');
  assert.match(expOrd.reason ?? '', /gross exposure/i);
  session.updateRiskPolicy({ maxGrossExposure: 50000 });

  // 5. Invalid SL geometry (BUY stopLevel >= entry price)
  const badSl = await session.submitManualMarketOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
    stopLevel: 96000,
  });
  assert.equal(badSl.state, 'REJECTED');
  assert.match(badSl.reason ?? '', /stop-loss/i);

  // 6. Non-TRADEABLE market status blocks order
  state.marketStatus = 'CLOSED';
  const details = await session.getMarketDetails('BTCUSD');
  assert.equal(details.marketStatus, 'CLOSED');
  const closedOrd = await session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 });
  assert.equal(closedOrd.state, 'REJECTED');
  assert.match(closedOrd.reason ?? '', /CLOSED/i);

  assert.equal(state.postPositionCalls, 0);
  await session.destroy();
});

test('Concurrency atomic reservation & duplicate idempotency key prevention', async () => {
  const state = createStubState();
  const session = await buildTestSession(state, 'demo');

  // 0.01 BTCUSD ~= $950 notional. Cap at $1200 so only 1 of 2 concurrent orders fits!
  session.updateRiskPolicy({ maxGrossExposure: 1200 });

  const [o1, o2] = await Promise.all([
    session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 }),
    session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01 }),
  ]);

  const states = [o1.state, o2.state].sort();
  assert.deepEqual(states, ['CONFIRMED', 'REJECTED']);
  assert.equal(state.postPositionCalls, 1);

  // Idempotency: two concurrent requests with same idempotencyKey dispatch once
  session.updateRiskPolicy({ maxGrossExposure: 50000 });
  const key = 'idem-same-key-001';
  const [d1, d2] = await Promise.all([
    session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01, idempotencyKey: key }),
    session.submitManualMarketOrder({ epic: 'BTCUSD', direction: 'BUY', size: 0.01, idempotencyKey: key }),
  ]);
  assert.equal(d1.internalOrderId, d2.internalOrderId);
  assert.equal(state.postPositionCalls, 2);
  await session.destroy();
});

test('Timeout after submission marks UNRESOLVED without duplicate retry, and unresolved confirmation resolves via reconciliation', async () => {
  // Part A: Timeout during POST /positions
  const timeoutState = createStubState({ postPositionBehavior: 'timeout' });
  const timeoutSession = await buildTestSession(timeoutState, 'demo');
  const timedOut = await timeoutSession.submitManualMarketOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
  });
  assert.equal(timedOut.state, 'UNRESOLVED');
  assert.equal(timeoutState.postPositionCalls, 1); // No automatic retry!
  assert.equal(timeoutSession.getSnapshot().reconciliation?.inSync, false);
  assert.ok((timedOut.reservedExposure ?? 0) > 0);
  await timeoutSession.destroy();

  // Part B: Confirmation initially 404/unresolved -> remains UNRESOLVED until reconciliation resolves
  const reconState = createStubState({ confirmBehavior: 'unresolved' });
  const reconSession = await buildTestSession(reconState, 'demo');
  const pendingOrd = await reconSession.submitManualMarketOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
  });
  assert.equal(pendingOrd.state, 'UNRESOLVED');
  assert.ok(pendingOrd.dealReference);
  assert.equal(reconSession.getSnapshot().reconciliation?.inSync, false);

  // Now broker confirmation becomes available
  reconState.confirmBehavior = 'accept';
  const report = await reconSession.runReconciliation();
  assert.equal(report.inSync, true);
  assert.equal(report.unresolvedOrdersCount, 0);
  assert.equal(reconSession.getSnapshot().orderLedger[0]?.state, 'CONFIRMED');
  assert.equal(reconSession.getSnapshot().orderLedger[0]?.reservedExposure, 0);
  await reconSession.destroy();
});

test('LIVE environment safety guard blocks execution & strategy arming when CAP_ALLOW_LIVE_TRADING is unset', async () => {
  const prev = process.env.CAP_ALLOW_LIVE_TRADING;
  delete process.env.CAP_ALLOW_LIVE_TRADING;
  try {
    const state = createStubState();
    const liveSession = await buildTestSession(state, 'live');
    assert.equal(liveSession.getHealth().liveExecutionAllowed, false);

    const liveOrd = await liveSession.submitManualMarketOrder({
      epic: 'BTCUSD',
      direction: 'BUY',
      size: 0.01,
    });
    assert.equal(liveOrd.state, 'REJECTED');
    assert.match(liveOrd.reason ?? '', /LIVE order routing is prohibited/i);
    assert.equal(state.postPositionCalls, 0);

    const stratId = liveSession.getSnapshot().strategies[0].id;
    assert.throws(() => liveSession.setStrategyArmed(stratId, true), /LIVE environment/i);
    await liveSession.destroy();
  } finally {
    if (prev !== undefined) process.env.CAP_ALLOW_LIVE_TRADING = prev;
  }
});

test('Modular indicator engine computes full quantitative feature vector & evaluates new strategy templates', () => {
  const baseTs = 1700000000;
  // Build deterministic rising + slight pullback + continuation bars
  const closes: number[] = [];
  for (let i = 0; i < 45; i++) {
    closes.push(100 + i * 0.8 + (i === 41 ? -1.4 : i === 42 ? -1.8 : i >= 43 ? (i - 42) * 2.2 : 0));
  }
  const candles: OhlcCandle[] = closes.map((c, idx) => ({
    time: baseTs + idx * 900,
    open: c - 0.3,
    high: c + 0.9,
    low: c - 0.9,
    close: c,
    volume: 100 + idx * 2,
  }));

  const snap = computeIndicatorSnapshot(candles, {
    fastPeriod: 5,
    slowPeriod: 15,
    rsiPeriod: 14,
    rsiOversold: 30,
    rsiOverbought: 70,
    atrPeriod: 14,
    breakoutLookback: 10,
    atrMultiplier: 1.5,
    macdSignalPeriod: 9,
    stopDistancePct: 0.75,
    takeProfitPct: 1.5,
  });

  assert.ok(snap);
  assert.ok(typeof snap.adx === 'number');
  assert.ok(typeof snap.bollingerUpper === 'number');
  assert.ok(typeof snap.supertrend === 'number');
  assert.ok(typeof snap.vwap === 'number');
  assert.ok(typeof snap.zScore === 'number');
  assert.ok(snap.marketStructure !== undefined);

  const pullbackStrat: StrategyConfig = {
    id: 'pb-1',
    name: 'Pullback Test',
    template: 'PULLBACK_TREND',
    epic: 'BTCUSD',
    resolution: 'MINUTE_15',
    orderSize: 0.01,
    maxCapitalExposure: 5000,
    enabled: true,
    armed: false,
    parameters: {
      fastPeriod: 5,
      slowPeriod: 15,
      rsiPeriod: 14,
      rsiOversold: 35,
      rsiOverbought: 65,
      atrPeriod: 14,
      breakoutLookback: 10,
      atrMultiplier: 1.5,
      macdSignalPeriod: 9,
      stopDistancePct: 0.75,
      takeProfitPct: 1.5,
    },
    lastIndicator: null,
    lastSignal: null,
    lastEvaluatedAt: null,
    lastOrderAt: null,
    ordersSubmittedCount: 0,
  };
  const pbEval = evaluateStrategy(pullbackStrat, candles);
  assert.ok(pbEval);
  assert.ok(['BUY', 'SELL', 'HOLD'].includes(pbEval.direction));

  const squeezeStrat: StrategyConfig = { ...pullbackStrat, id: 'sq-1', template: 'VOLATILITY_SQUEEZE' };
  const sqEval = evaluateStrategy(squeezeStrat, candles);
  assert.ok(sqEval);
  assert.ok(['BUY', 'SELL', 'HOLD'].includes(sqEval.direction));
});

test('Market Intelligence classifies TRENDING regime and detects ABNORMAL shock / spread spikes', () => {
  const baseTs = 1700000000;
  const trendCandles: OhlcCandle[] = Array.from({ length: 50 }, (_, i) => {
    const c = 100 + i * 0.6;
    return { time: baseTs + i * 900, open: c - 0.2, high: c + 0.4, low: c - 0.3, close: c, volume: 50 };
  });
  const trendIntel = classifyMarketRegime({ candles: trendCandles });
  assert.ok(trendIntel);
  assert.equal(trendIntel.trendDirection, 'BULLISH');
  assert.equal(trendIntel.regime, 'TRENDING');

  // Extreme Z-score spike & wide spread triggers ABNORMAL
  const shockCandles = [...trendCandles];
  const last = shockCandles[shockCandles.length - 1];
  shockCandles[shockCandles.length - 1] = {
    ...last,
    high: last.close * 1.15,
    close: last.close * 1.15,
  };
  const abnormalIntel = classifyMarketRegime({
    candles: shockCandles,
    quote: {
      epic: 'BTCUSD',
      bid: 100,
      offer: 102,
      spread: 2,
      spreadPct: 2.0,
      timestamp: Date.now(),
      receivedAt: Date.now(),
    },
  });
  assert.ok(abnormalIntel);
  assert.equal(abnormalIntel.regime, 'ABNORMAL');
  assert.ok(abnormalIntel.anomalies.length >= 1);
});

test('Central Strategy Orchestrator enforces conflict prevention, correlation cap, and backtest auto-suspension', () => {
  const baseStrat: StrategyConfig = {
    id: 's-main',
    name: 'Trend Alpha',
    template: 'EMA_CROSSOVER',
    epic: 'BTCUSD',
    resolution: 'MINUTE_15',
    orderSize: 0.01,
    maxCapitalExposure: 5000,
    enabled: true,
    armed: true,
    parameters: {
      fastPeriod: 9,
      slowPeriod: 21,
      rsiPeriod: 14,
      rsiOversold: 30,
      rsiOverbought: 70,
      atrPeriod: 14,
      breakoutLookback: 10,
      atrMultiplier: 1.5,
      macdSignalPeriod: 9,
      stopDistancePct: 0.75,
      takeProfitPct: 1.5,
    },
    lastIndicator: null,
    lastSignal: null,
    lastEvaluatedAt: null,
    lastOrderAt: null,
    ordersSubmittedCount: 0,
  };

  const defaultPolicy = {
    killSwitchActive: false,
    maxDailyLoss: 2500,
    maxGrossExposure: 100000,
    maxSingleOrderSize: 25,
    maxOpenPositions: 10,
    maxFeedStalenessMs: 45000,
    minSecondsBetweenStrategyOrders: 60,
    haltOnReconciliationMismatch: true,
    maxCorrelationExposure: 1,
    autoLifecycleManagement: true,
  };

  // 1. Auto-suspension when backtest failed severely
  const badBacktestDecision = evaluateOrchestratorGate({
    strategy: {
      ...baseStrat,
      lastBacktest: {
        ranAt: Date.now(),
        barsEvaluated: 200,
        totalTrades: 12,
        winRatePct: 20,
        profitFactor: 0.45,
        netReturnPct: -11.4,
        maxDrawdownPct: 14,
        sharpeEstimate: -1.1,
      },
    },
    proposedDirection: 'BUY',
    allStrategies: [baseStrat],
    positions: [],
    correlations: [],
    riskPolicy: defaultPolicy,
  });
  assert.equal(badBacktestDecision.status, 'AUTO_SUSPENDED');
  assert.equal(badBacktestDecision.allowExecution, false);

  // 2. Opposing active position causes CONFLICT_SUPPRESSED
  const conflictDecision = evaluateOrchestratorGate({
    strategy: baseStrat,
    proposedDirection: 'BUY',
    allStrategies: [baseStrat],
    positions: [
      {
        dealId: 'DEAL-OPP',
        epic: 'BTCUSD',
        instrumentName: 'Bitcoin / USD',
        instrumentType: 'CRYPTOCURRENCIES',
        marketStatus: 'TRADEABLE',
        direction: 'SELL',
        size: 0.01,
        level: 95000,
        upl: 0,
        currency: 'USD',
        createdDateUTC: new Date().toISOString(),
      },
    ],
    correlations: [],
    riskPolicy: defaultPolicy,
  });
  assert.equal(conflictDecision.status, 'CONFLICT_SUPPRESSED');
  assert.equal(conflictDecision.allowExecution, false);

  // 3. Correlated open position hits CORRELATION_CAPPED when maxCorrelationExposure=1
  const corrDecision = evaluateOrchestratorGate({
    strategy: baseStrat,
    proposedDirection: 'BUY',
    allStrategies: [baseStrat],
    positions: [
      {
        dealId: 'DEAL-ETH',
        epic: 'ETHUSD',
        instrumentName: 'Ethereum / USD',
        instrumentType: 'CRYPTOCURRENCIES',
        marketStatus: 'TRADEABLE',
        direction: 'BUY',
        size: 0.1,
        level: 3200,
        upl: 10,
        currency: 'USD',
        createdDateUTC: new Date().toISOString(),
      },
    ],
    correlations: [{ epicA: 'BTCUSD', epicB: 'ETHUSD', correlation: 0.91 }],
    riskPolicy: defaultPolicy,
  });
  assert.equal(corrDecision.status, 'CORRELATION_CAPPED');
  assert.equal(corrDecision.allowExecution, false);
});

test('Historical Backtester simulates deterministic performance metrics across candles', () => {
  const baseTs = 1700000000;
  const candles: OhlcCandle[] = Array.from({ length: 90 }, (_, idx) => {
    const wave = Math.sin(idx / 6) * 4 + idx * 0.25;
    const c = 100 + wave;
    return {
      time: baseTs + idx * 900,
      open: c - 0.3,
      high: c + 1.2,
      low: c - 1.2,
      close: c,
      volume: 100,
    };
  });
  const strat: StrategyConfig = {
    id: 'bt-1',
    name: 'Backtest EMA',
    template: 'EMA_CROSSOVER',
    epic: 'BTCUSD',
    resolution: 'MINUTE_15',
    orderSize: 0.01,
    maxCapitalExposure: 5000,
    enabled: true,
    armed: false,
    parameters: {
      fastPeriod: 5,
      slowPeriod: 15,
      rsiPeriod: 14,
      rsiOversold: 30,
      rsiOverbought: 70,
      atrPeriod: 14,
      breakoutLookback: 10,
      atrMultiplier: 1.5,
      macdSignalPeriod: 9,
      stopDistancePct: 1.0,
      takeProfitPct: 2.0,
    },
    lastIndicator: null,
    lastSignal: null,
    lastEvaluatedAt: null,
    lastOrderAt: null,
    ordersSubmittedCount: 0,
  };
  const summary1 = runStrategyBacktest(strat, candles);
  const summary2 = runStrategyBacktest(strat, candles);
  assert.equal(summary1.barsEvaluated, 90);
  assert.equal(summary1.totalTrades, summary2.totalTrades);
  assert.equal(summary1.netReturnPct, summary2.netReturnPct);
  assert.ok(summary1.totalTrades >= 1);
});

test('Trade Lifecycle Engine tightens trailing stops on favorable DEMO moves, closes invalidated ABNORMAL trades, and respects LIVE block', async () => {
  const state = createStubState({ bid: 95000, offer: 95020 });
  const session = await buildTestSession(state, 'demo');

  const opened = await session.submitManualMarketOrder({
    epic: 'BTCUSD',
    direction: 'BUY',
    size: 0.01,
    stopLevel: 93500,
    profitLevel: 99000,
  });
  assert.equal(opened.state, 'CONFIRMED');

  // Compute baseline intelligence on smooth trend bars (94800..95095)
  await session.computeIntelligenceForEpic('BTCUSD', 'MINUTE_15');

  // Gradual favorable move (+0.5%, ~95500) -> tightens trailing SL upward via PUT /positions/:dealId
  state.bid = 95500;
  state.offer = 95520;
  session.handleIncomingQuote({
    epic: 'BTCUSD',
    bid: 95500,
    offer: 95520,
    spread: 20,
    spreadPct: 0.02,
    timestamp: Date.now(),
    receivedAt: Date.now(),
    productType: 'CRYPTOCURRENCIES',
  });
  await session.syncAccountPortfolio();

  const trailEvents = await session.evaluateOpenPositionsLifecycle();
  assert.ok(state.putPositionCalls >= 1);
  assert.ok(trailEvents.some((e) => e.action === 'TIGHTEN_STOP'));
  assert.equal(session.getSnapshot().orderLedger[0]?.source, 'LIFECYCLE');
  assert.equal(session.getSnapshot().orderLedger[0]?.action, 'MODIFY');

  // Extreme ABNORMAL shock + wide spread -> triggers CLOSE_INVALIDATED
  state.bid = 99500;
  state.offer = 101500;
  session.handleIncomingQuote({
    epic: 'BTCUSD',
    bid: 99500,
    offer: 101500,
    spread: 2000,
    spreadPct: 2.01,
    timestamp: Date.now() + 900_000,
    receivedAt: Date.now(),
    productType: 'CRYPTOCURRENCIES',
  });
  await session.computeIntelligenceForEpic('BTCUSD', 'MINUTE_15');
  const exitEvents = await session.evaluateOpenPositionsLifecycle();
  assert.ok(state.deletePositionCalls >= 1);
  assert.ok(exitEvents.some((e) => e.action === 'CLOSE_INVALIDATED'));
  assert.equal(session.getSnapshot().orderLedger[0]?.source, 'LIFECYCLE');
  assert.equal(session.getSnapshot().orderLedger[0]?.action, 'CLOSE');
  await session.destroy();

  // Direct unit guard check: live mode / auto-disabled refuses autonomous lifecycle mutations
  const livePlan = evaluatePositionLifecycle({
    position: {
      dealId: 'LIVE-1',
      epic: 'BTCUSD',
      instrumentName: 'Bitcoin / USD',
      instrumentType: 'CRYPTOCURRENCIES',
      marketStatus: 'TRADEABLE',
      direction: 'BUY',
      size: 0.01,
      level: 95000,
      upl: 20,
      stopLevel: 93500,
      currency: 'USD',
      createdDateUTC: new Date().toISOString(),
    },
    globalAutoEnabled: false,
  });
  assert.equal(livePlan.action, 'NONE');
});
