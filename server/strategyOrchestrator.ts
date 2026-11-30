import type {
  BacktestSummary,
  CorrelationPair,
  MarketIntelligenceReport,
  OhlcCandle,
  OrderDirection,
  PositionRecord,
  RiskPolicy,
  StrategyConfig,
  StrategyOrchestratorStatus,
} from '../src/types/trading.ts';
import { evaluateStrategy } from './indicators.ts';

export interface OrchestrationDecision {
  status: StrategyOrchestratorStatus;
  allowExecution: boolean;
  reason: string;
}

const REGIME_AFFINITY: Record<StrategyConfig['template'], string[]> = {
  EMA_CROSSOVER: ['TRENDING', 'REVERSAL', 'HIGH_VOLATILITY'],
  PULLBACK_TREND: ['TRENDING'],
  MACD_MOMENTUM: ['TRENDING', 'REVERSAL', 'HIGH_VOLATILITY'],
  ATR_BREAKOUT: ['LOW_VOLATILITY', 'HIGH_VOLATILITY', 'TRENDING'],
  VOLATILITY_SQUEEZE: ['LOW_VOLATILITY', 'RANGING', 'HIGH_VOLATILITY'],
  RSI_MEAN_REVERSION: ['RANGING', 'LOW_VOLATILITY'],
  MULTI_TIMEFRAME: ['TRENDING', 'REVERSAL'],
  AI_ASSISTED: ['TRENDING', 'RANGING', 'REVERSAL', 'LOW_VOLATILITY'],
};

export function evaluateOrchestratorGate(params: {
  strategy: StrategyConfig;
  proposedDirection: OrderDirection | 'HOLD';
  allStrategies: StrategyConfig[];
  positions: PositionRecord[];
  intelligence?: MarketIntelligenceReport | null;
  correlations: CorrelationPair[];
  riskPolicy: RiskPolicy;
}): OrchestrationDecision {
  const {
    strategy,
    proposedDirection,
    allStrategies,
    positions,
    intelligence,
    correlations,
    riskPolicy,
  } = params;

  // 1. Auto-suspension if recent backtest shows negative expectation & poor profit factor
  if (
    strategy.lastBacktest &&
    strategy.lastBacktest.totalTrades >= 6 &&
    strategy.lastBacktest.profitFactor < 0.7 &&
    strategy.lastBacktest.netReturnPct < -5
  ) {
    return {
      status: 'AUTO_SUSPENDED',
      allowExecution: false,
      reason: `Auto-suspended: backtest PF ${strategy.lastBacktest.profitFactor.toFixed(2)} (${strategy.lastBacktest.netReturnPct.toFixed(2)}%)`,
    };
  }

  // 2. Market Regime Compatibility & Abnormal Protection
  if (intelligence) {
    if (intelligence.regime === 'ABNORMAL') {
      return {
        status: 'REGIME_FILTERED',
        allowExecution: false,
        reason: `Abnormality protection active (${intelligence.anomalies[0] ?? 'ABNORMAL regime'})`,
      };
    }
    const preferredRegimes = REGIME_AFFINITY[strategy.template] ?? [];
    if (
      preferredRegimes.length > 0 &&
      !preferredRegimes.includes(intelligence.regime) &&
      intelligence.confidence >= 72
    ) {
      return {
        status: 'REGIME_FILTERED',
        allowExecution: false,
        reason: `Template ${strategy.template} filtered during ${intelligence.regime} regime (${intelligence.confidence}% confidence)`,
      };
    }
  }

  if (proposedDirection === 'HOLD') {
    return {
      status: 'ELIGIBLE',
      allowExecution: true,
      reason: `Compatible with current market regime (${intelligence?.regime ?? 'UNKNOWN'})`,
    };
  }

  // 3. Conflict Prevention: Block opposing strategy signal on same epic if higher-priority/armed strategy or open position opposes
  const opposingOpenPos = positions.find(
    (p) => p.epic === strategy.epic && p.direction !== proposedDirection,
  );
  if (opposingOpenPos) {
    return {
      status: 'CONFLICT_SUPPRESSED',
      allowExecution: false,
      reason: `Suppressed ${proposedDirection} on ${strategy.epic}: open ${opposingOpenPos.direction} position (${opposingOpenPos.dealId}) active`,
    };
  }

  const opposingActiveStrategy = allStrategies.find(
    (other) =>
      other.id !== strategy.id &&
      other.enabled &&
      other.epic === strategy.epic &&
      other.lastSignal &&
      other.lastSignal.direction !== 'HOLD' &&
      other.lastSignal.direction !== proposedDirection &&
      Date.now() - other.lastSignal.timestamp < 5 * 60_000,
  );
  if (opposingActiveStrategy) {
    return {
      status: 'CONFLICT_SUPPRESSED',
      allowExecution: false,
      reason: `Signal conflict with ${opposingActiveStrategy.name} (${opposingActiveStrategy.lastSignal?.direction})`,
    };
  }

  // 4. Correlation Cap: Avoid stacking highly correlated positions (> 0.80) in the same direction
  const maxCorrPositions = riskPolicy.maxCorrelationExposure ?? 2;
  let correlatedSameDirectionCount = 0;
  for (const pos of positions) {
    if (pos.epic === strategy.epic && pos.direction === proposedDirection) {
      correlatedSameDirectionCount += 1;
      continue;
    }
    const pair = correlations.find(
      (c) =>
        (c.epicA === strategy.epic && c.epicB === pos.epic) ||
        (c.epicB === strategy.epic && c.epicA === pos.epic),
    );
    if (pair && pair.correlation >= 0.8 && pos.direction === proposedDirection) {
      correlatedSameDirectionCount += 1;
    }
  }

  if (correlatedSameDirectionCount >= maxCorrPositions) {
    return {
      status: 'CORRELATION_CAPPED',
      allowExecution: false,
      reason: `Correlation exposure cap reached (${correlatedSameDirectionCount}/${maxCorrPositions} correlated positions)`,
    };
  }

  return {
    status: 'ELIGIBLE',
    allowExecution: true,
    reason: `Cleared by Orchestrator (${intelligence?.regime ?? 'LIVE'} regime)`,
  };
}

export function runStrategyBacktest(
  strategy: StrategyConfig,
  candles: OhlcCandle[],
): BacktestSummary {
  if (candles.length < 40) {
    return {
      ranAt: Date.now(),
      barsEvaluated: candles.length,
      totalTrades: 0,
      winRatePct: 0,
      profitFactor: 0,
      netReturnPct: 0,
      maxDrawdownPct: 0,
      sharpeEstimate: 0,
    };
  }

  let equity = 100;
  let peakEquity = 100;
  let maxDrawdownPct = 0;
  let openTrade: {
    direction: OrderDirection;
    entry: number;
    stop: number;
    target: number;
  } | null = null;
  const returns: number[] = [];
  let wins = 0;
  let grossProfit = 0;
  let grossLoss = 0;

  const stopPct = Math.max(0.05, strategy.parameters.stopDistancePct) / 100;
  const tpPct = Math.max(0.05, strategy.parameters.takeProfitPct) / 100;

  for (let i = 32; i < candles.length; i++) {
    const bar = candles[i];

    if (openTrade) {
      let exitPrice: number | null = null;
      if (openTrade.direction === 'BUY') {
        if (bar.low <= openTrade.stop) exitPrice = openTrade.stop;
        else if (bar.high >= openTrade.target) exitPrice = openTrade.target;
      } else {
        if (bar.high >= openTrade.stop) exitPrice = openTrade.stop;
        else if (bar.low <= openTrade.target) exitPrice = openTrade.target;
      }

      if (exitPrice !== null) {
        const rawRet =
          openTrade.direction === 'BUY'
            ? (exitPrice - openTrade.entry) / openTrade.entry
            : (openTrade.entry - exitPrice) / openTrade.entry;
        const pct = rawRet * 100;
        returns.push(pct);
        equity *= 1 + rawRet;
        peakEquity = Math.max(peakEquity, equity);
        const dd = ((peakEquity - equity) / peakEquity) * 100;
        maxDrawdownPct = Math.max(maxDrawdownPct, dd);
        if (pct >= 0) {
          wins += 1;
          grossProfit += pct;
        } else {
          grossLoss += Math.abs(pct);
        }
        openTrade = null;
        continue;
      }
    }

    if (!openTrade) {
      const evaluation = evaluateStrategy(strategy, candles.slice(0, i + 1));
      if (evaluation && evaluation.direction !== 'HOLD') {
        const entry = bar.close;
        const dir = evaluation.direction;
        openTrade = {
          direction: dir,
          entry,
          stop: dir === 'BUY' ? entry * (1 - stopPct) : entry * (1 + stopPct),
          target: dir === 'BUY' ? entry * (1 + tpPct) : entry * (1 - tpPct),
        };
      }
    }
  }

  // Mark-to-market close at final bar if still open
  if (openTrade) {
    const lastClose = candles[candles.length - 1].close;
    const rawRet =
      openTrade.direction === 'BUY'
        ? (lastClose - openTrade.entry) / openTrade.entry
        : (openTrade.entry - lastClose) / openTrade.entry;
    const pct = rawRet * 100;
    returns.push(pct);
    equity *= 1 + rawRet;
    if (pct >= 0) {
      wins += 1;
      grossProfit += pct;
    } else {
      grossLoss += Math.abs(pct);
    }
  }

  const totalTrades = returns.length;
  const winRatePct = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 9.99 : 0;
  const netReturnPct = equity - 100;

  let sharpeEstimate = 0;
  if (returns.length > 1) {
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / returns.length;
    const std = Math.sqrt(variance);
    if (std > 0) sharpeEstimate = (mean / std) * Math.sqrt(returns.length);
  }

  return {
    ranAt: Date.now(),
    barsEvaluated: candles.length,
    totalTrades,
    winRatePct: Number(winRatePct.toFixed(1)),
    profitFactor: Number(profitFactor.toFixed(2)),
    netReturnPct: Number(netReturnPct.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeEstimate: Number(sharpeEstimate.toFixed(2)),
  };
}
