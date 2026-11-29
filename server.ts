import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { CapitalApiError, CapitalRestClient } from './server/capitalClient.ts';
import { SessionManager, type TradingSession } from './server/tradingCore.ts';
import type {
  BrokerEnvironment,
  ChartResolution,
  OrderDirection,
  StrategyTemplateId,
  WorkingOrderType,
} from './src/types/trading.ts';

declare global {
  namespace Express {
    interface Request {
      tradingSession?: TradingSession;
      sessionToken?: string;
    }
  }
}

const VALID_RESOLUTIONS: ChartResolution[] = [
  'MINUTE',
  'MINUTE_5',
  'MINUTE_15',
  'MINUTE_30',
  'HOUR',
  'HOUR_4',
  'DAY',
  'WEEK',
];

const VALID_TEMPLATES: StrategyTemplateId[] = [
  'EMA_CROSSOVER',
  'RSI_MEAN_REVERSION',
  'ATR_BREAKOUT',
  'MACD_MOMENTUM',
];

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function isValidEpic(epic: unknown): epic is string {
  return typeof epic === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(epic);
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const sessionManager = new SessionManager();

  app.use(express.json({ limit: '256kb' }));

  // Auth middleware for protected broker routes
  const requireBrokerSession = (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const session = sessionManager.get(token);
    if (!session || !token) {
      res.status(401).json({ error: 'Not connected to Capital.com. Please sign in with your broker credentials.' });
      return;
    }
    req.tradingSession = session;
    req.sessionToken = token;
    next();
  };

  // Public diagnostic check against Capital.com /api/v1/time
  app.get('/api/broker/ping-endpoint', async (req, res, next) => {
    try {
      const envParam = req.query.environment === 'live' ? 'live' : 'demo';
      const client = new CapitalRestClient(envParam);
      const time = await client.getServerTime();
      res.json({ environment: envParam, ...time });
    } catch (err) {
      next(err);
    }
  });

  // Connect & authenticate with Capital.com (in-memory session only)
  app.post('/api/broker/connect', async (req, res, next) => {
    try {
      const { environment, apiKey, identifier, password, previousSessionToken } = req.body ?? {};
      const env: BrokerEnvironment = environment === 'live' ? 'live' : 'demo';

      if (typeof apiKey !== 'string' || apiKey.trim().length < 4) {
        res.status(400).json({ error: 'A valid Capital.com API key is required.' });
        return;
      }
      if (typeof identifier !== 'string' || identifier.trim().length < 2) {
        res.status(400).json({ error: 'Capital.com login identifier (email/username) is required.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 2) {
        res.status(400).json({ error: 'Capital.com API key custom password is required.' });
        return;
      }

      if (typeof previousSessionToken === 'string' && previousSessionToken) {
        await sessionManager.disconnect(previousSessionToken).catch(() => undefined);
      }

      const result = await sessionManager.connect({
        environment: env,
        apiKey: apiKey.trim(),
        identifier: identifier.trim(),
        password,
      });

      console.info(
        `[Capital.com] Session connected (${env.toUpperCase()}) account=${result.snapshot.session.currentAccountId} instruments=${Object.keys(result.snapshot.instruments).length}`,
      );
      res.json(result);
    } catch (err) {
      console.error(
        `[Capital.com] Connect failed:`,
        err instanceof Error ? err.message : String(err),
      );
      next(err);
    }
  });

  app.post('/api/broker/disconnect', requireBrokerSession, async (req, res, next) => {
    try {
      await sessionManager.disconnect(req.sessionToken!);
      res.json({ disconnected: true });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/workspace/snapshot', requireBrokerSession, (req, res) => {
    res.json(req.tradingSession!.getSnapshot());
  });

  app.put('/api/broker/account', requireBrokerSession, async (req, res, next) => {
    try {
      const { accountId } = req.body ?? {};
      if (typeof accountId !== 'string' || !accountId.trim()) {
        res.status(400).json({ error: 'accountId is required' });
        return;
      }
      const session = await req.tradingSession!.switchAccount(accountId.trim());
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  // Market discovery & live prices
  app.get('/api/markets', requireBrokerSession, async (req, res, next) => {
    try {
      const searchTerm = typeof req.query.searchTerm === 'string' ? req.query.searchTerm.trim() : undefined;
      const markets = await req.tradingSession!.searchMarkets(searchTerm);
      res.json({ markets });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/markets/navigation', requireBrokerSession, async (req, res, next) => {
    try {
      const nodeId = typeof req.query.nodeId === 'string' && req.query.nodeId ? req.query.nodeId : undefined;
      const nav = await req.tradingSession!.getMarketNavigation(nodeId);
      res.json(nav);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/markets/:epic', requireBrokerSession, async (req, res, next) => {
    try {
      if (!isValidEpic(req.params.epic)) {
        res.status(400).json({ error: 'Invalid epic identifier' });
        return;
      }
      const instrument = await req.tradingSession!.getMarketDetails(req.params.epic);
      res.json({ instrument });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/chart/select', requireBrokerSession, async (req, res, next) => {
    try {
      const { epic, resolution } = req.body ?? {};
      if (!isValidEpic(epic)) {
        res.status(400).json({ error: 'Invalid epic identifier' });
        return;
      }
      const resValue: ChartResolution = VALID_RESOLUTIONS.includes(resolution) ? resolution : 'MINUTE_15';
      const data = await req.tradingSession!.setActiveChart(epic, resValue);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/stream/pin', requireBrokerSession, async (req, res, next) => {
    try {
      const { epic, pinned } = req.body ?? {};
      if (!isValidEpic(epic)) {
        res.status(400).json({ error: 'Invalid epic identifier' });
        return;
      }
      const streamBudget = await req.tradingSession!.pinEpic(epic, Boolean(pinned));
      res.json({ streamBudget });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/markets/:epic/sentiment', requireBrokerSession, async (req, res, next) => {
    try {
      if (!isValidEpic(req.params.epic)) {
        res.status(400).json({ error: 'Invalid epic identifier' });
        return;
      }
      const sentiment = await req.tradingSession!.getClientSentiment(req.params.epic);
      res.json({ sentiment });
    } catch (err) {
      next(err);
    }
  });

  // Orders & Positions (routed through Central Risk Engine + OMS + Confirm)
  app.post('/api/orders/market', requireBrokerSession, async (req, res, next) => {
    try {
      const { epic, direction, size, stopLevel, profitLevel, guaranteedStop, trailingStop, stopDistance, idempotencyKey } =
        req.body ?? {};
      if (!isValidEpic(epic)) {
        res.status(400).json({ error: 'Valid instrument epic is required' });
        return;
      }
      if (direction !== 'BUY' && direction !== 'SELL') {
        res.status(400).json({ error: 'Direction must be BUY or SELL' });
        return;
      }
      const numSize = Number(size);
      if (!Number.isFinite(numSize) || numSize <= 0) {
        res.status(400).json({ error: 'Order size must be a positive finite number' });
        return;
      }

      const record = await req.tradingSession!.submitManualMarketOrder({
        epic,
        direction: direction as OrderDirection,
        size: numSize,
        stopLevel: stopLevel !== undefined && stopLevel !== '' ? Number(stopLevel) : undefined,
        profitLevel: profitLevel !== undefined && profitLevel !== '' ? Number(profitLevel) : undefined,
        guaranteedStop: Boolean(guaranteedStop),
        trailingStop: Boolean(trailingStop),
        stopDistance: stopDistance !== undefined && stopDistance !== '' ? Number(stopDistance) : undefined,
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
      });

      res.json({ order: record });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/working', requireBrokerSession, async (req, res, next) => {
    try {
      const { epic, direction, size, level, type, stopLevel, profitLevel, guaranteedStop, idempotencyKey } = req.body ?? {};
      if (!isValidEpic(epic)) {
        res.status(400).json({ error: 'Valid instrument epic is required' });
        return;
      }
      if (direction !== 'BUY' && direction !== 'SELL') {
        res.status(400).json({ error: 'Direction must be BUY or SELL' });
        return;
      }
      if (type !== 'LIMIT' && type !== 'STOP') {
        res.status(400).json({ error: 'Working order type must be LIMIT or STOP' });
        return;
      }
      const numSize = Number(size);
      const numLevel = Number(level);
      if (!Number.isFinite(numSize) || numSize <= 0 || !Number.isFinite(numLevel) || numLevel <= 0) {
        res.status(400).json({ error: 'Valid positive size and entry level are required' });
        return;
      }

      const record = await req.tradingSession!.submitWorkingOrder({
        epic,
        direction: direction as OrderDirection,
        size: numSize,
        level: numLevel,
        type: type as WorkingOrderType,
        stopLevel: stopLevel !== undefined && stopLevel !== '' ? Number(stopLevel) : undefined,
        profitLevel: profitLevel !== undefined && profitLevel !== '' ? Number(profitLevel) : undefined,
        guaranteedStop: Boolean(guaranteedStop),
        idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
      });

      res.json({ order: record });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/positions/:dealId', requireBrokerSession, async (req, res, next) => {
    try {
      const { stopLevel, profitLevel, guaranteedStop, trailingStop } = req.body ?? {};
      const result = await req.tradingSession!.modifyPosition(req.params.dealId, {
        stopLevel: stopLevel === null ? null : stopLevel !== undefined && stopLevel !== '' ? Number(stopLevel) : undefined,
        profitLevel:
          profitLevel === null ? null : profitLevel !== undefined && profitLevel !== '' ? Number(profitLevel) : undefined,
        guaranteedStop: guaranteedStop !== undefined ? Boolean(guaranteedStop) : undefined,
        trailingStop: trailingStop !== undefined ? Boolean(trailingStop) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/positions/:dealId', requireBrokerSession, async (req, res, next) => {
    try {
      const result = await req.tradingSession!.closePosition(req.params.dealId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/workingorders/:dealId', requireBrokerSession, async (req, res, next) => {
    try {
      const { level, stopLevel, profitLevel } = req.body ?? {};
      const result = await req.tradingSession!.modifyWorkingOrder(req.params.dealId, {
        level: level !== undefined && level !== '' ? Number(level) : undefined,
        stopLevel: stopLevel === null ? null : stopLevel !== undefined && stopLevel !== '' ? Number(stopLevel) : undefined,
        profitLevel:
          profitLevel === null ? null : profitLevel !== undefined && profitLevel !== '' ? Number(profitLevel) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/workingorders/:dealId', requireBrokerSession, async (req, res, next) => {
    try {
      const result = await req.tradingSession!.cancelWorkingOrder(req.params.dealId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/history/activity', requireBrokerSession, async (req, res, next) => {
    try {
      const activities = await req.tradingSession!.getActivityHistory();
      res.json({ activities });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/history/transactions', requireBrokerSession, async (req, res, next) => {
    try {
      const transactions = await req.tradingSession!.getTransactionHistory();
      res.json({ transactions });
    } catch (err) {
      next(err);
    }
  });

  // Algorithmic Strategies
  app.post('/api/strategies', requireBrokerSession, (req, res) => {
    const { name, template, epic, resolution, orderSize, maxCapitalExposure, parameters } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Strategy name is required' });
      return;
    }
    if (!VALID_TEMPLATES.includes(template)) {
      res.status(400).json({ error: 'Invalid strategy template' });
      return;
    }
    if (!isValidEpic(epic)) {
      res.status(400).json({ error: 'Valid instrument epic is required' });
      return;
    }
    const resValue: ChartResolution = VALID_RESOLUTIONS.includes(resolution) ? resolution : 'MINUTE_15';
    const numSize = Number(orderSize);
    const numCap = Number(maxCapitalExposure);
    if (!Number.isFinite(numSize) || numSize <= 0 || !Number.isFinite(numCap) || numCap <= 0) {
      res.status(400).json({ error: 'Valid positive order size and capital exposure cap are required' });
      return;
    }

    const strategy = req.tradingSession!.createStrategy({
      name,
      template,
      epic,
      resolution: resValue,
      orderSize: numSize,
      maxCapitalExposure: numCap,
      parameters,
    });
    res.json({ strategy });
  });

  app.patch('/api/strategies/:id', requireBrokerSession, (req, res, next) => {
    try {
      const strategy = req.tradingSession!.updateStrategy(req.params.id, req.body ?? {});
      res.json({ strategy });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/strategies/:id/arm', requireBrokerSession, (req, res, next) => {
    try {
      const { armed } = req.body ?? {};
      const strategy = req.tradingSession!.setStrategyArmed(req.params.id, Boolean(armed));
      res.json({ strategy });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/strategies/:id', requireBrokerSession, (req, res) => {
    req.tradingSession!.deleteStrategy(req.params.id);
    res.json({ deleted: true });
  });

  // Risk Authority & Reconciliation
  app.put('/api/risk/policy', requireBrokerSession, (req, res) => {
    const policy = req.tradingSession!.updateRiskPolicy(req.body ?? {});
    res.json({ riskPolicy: policy });
  });

  app.post('/api/risk/kill-switch', requireBrokerSession, (req, res) => {
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : true;
    const result = req.tradingSession!.triggerKillSwitch(active);
    res.json(result);
  });

  app.post('/api/reconcile', requireBrokerSession, async (req, res, next) => {
    try {
      const report = await req.tradingSession!.runReconciliation();
      res.json({ reconciliation: report });
    } catch (err) {
      next(err);
    }
  });

  // Central API Error Handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof CapitalApiError) {
      res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({
        error: err.message,
        errorCode: err.errorCode,
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  // WebSocket Upgrade for authenticated client streams (/ws?token=...)
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname !== '/ws') {
      return;
    }
    const token = url.searchParams.get('token') ?? undefined;
    const session = sessionManager.get(token);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      session.attachClientWs(ws);
    });
  });

  // Vite dev middleware vs production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ATHEER Trading Pro server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ATHEER Trading Pro server:', err);
  process.exit(1);
});
