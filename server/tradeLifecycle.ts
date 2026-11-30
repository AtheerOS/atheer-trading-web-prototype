import type {
  LifecycleStage,
  LiveQuote,
  MarketInstrument,
  MarketIntelligenceReport,
  PositionLifecycleState,
  PositionRecord,
} from '../src/types/trading.ts';

export interface LifecycleEvaluationPlan {
  state: PositionLifecycleState;
  action: 'NONE' | 'TIGHTEN_STOP' | 'CLOSE_INVALIDATED';
  newStopLevel?: number;
  newProfitLevel?: number;
  reason: string;
}

export function evaluatePositionLifecycle(params: {
  position: PositionRecord;
  prevState?: PositionLifecycleState;
  quote?: LiveQuote;
  instrument?: MarketInstrument;
  intelligence?: MarketIntelligenceReport | null;
  globalAutoEnabled: boolean;
  atrTrailMultiplier?: number;
}): LifecycleEvaluationPlan {
  const {
    position,
    prevState,
    quote,
    instrument,
    intelligence,
    globalAutoEnabled,
    atrTrailMultiplier = 1.6,
  } = params;

  const now = Date.now();
  const autoManaged = prevState?.autoManaged ?? globalAutoEnabled;
  const trailingMode = prevState?.trailingMode ?? 'ATR_DYNAMIC';
  const currentPrice =
    position.direction === 'BUY'
      ? quote?.bid ?? position.bid ?? position.level
      : quote?.offer ?? position.offer ?? position.level;

  const entry = position.level;
  const atr = intelligence?.indicators.atr;
  const stopDistMin = instrument?.minStopOrProfitDistance ?? (entry * 0.001);
  const stepRound = (val: number) => Number(val.toFixed(5));

  // Assess thesis health based on unrealized movement, regime, and market structure
  let healthScore = 72;
  let thesisStatus: PositionLifecycleState['thesisStatus'] = 'INTACT';
  const directionDelta =
    position.direction === 'BUY' ? currentPrice - entry : entry - currentPrice;
  const favorableMovePct = entry > 0 ? (directionDelta / entry) * 100 : 0;

  if (intelligence) {
    const alignsWithTrend =
      (position.direction === 'BUY' && intelligence.trendDirection === 'BULLISH') ||
      (position.direction === 'SELL' && intelligence.trendDirection === 'BEARISH');
    const opposesTrend =
      (position.direction === 'BUY' && intelligence.trendDirection === 'BEARISH') ||
      (position.direction === 'SELL' && intelligence.trendDirection === 'BULLISH');

    if (intelligence.regime === 'ABNORMAL') {
      healthScore -= 38;
    } else if (opposesTrend && intelligence.indicators.marketStructure?.chochDetected) {
      healthScore -= 42;
    } else if (opposesTrend) {
      healthScore -= 20;
    } else if (alignsWithTrend) {
      healthScore += 14;
    }

    if (
      (position.direction === 'BUY' && (intelligence.indicators.rsi ?? 50) > 80) ||
      (position.direction === 'SELL' && (intelligence.indicators.rsi ?? 50) < 20)
    ) {
      healthScore -= 12;
    }
  }

  if (favorableMovePct > 0.35) healthScore += 10;
  if (favorableMovePct < -0.75) healthScore -= 18;
  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  if (healthScore < 35) thesisStatus = 'INVALIDATED';
  else if (healthScore < 58) thesisStatus = 'WEAKENING';

  // Determine Lifecycle Stage
  let stage: LifecycleStage = prevState?.stage ?? 'ENTRY';
  if (position.stopLevel !== undefined || position.profitLevel !== undefined) {
    stage = favorableMovePct >= 0.25 ? 'TRAIL' : 'PROTECT';
  }
  if (thesisStatus === 'WEAKENING') stage = 'RE_EVALUATE';
  if (thesisStatus === 'INVALIDATED') stage = 'EXIT';

  const baseState: PositionLifecycleState = {
    dealId: position.dealId,
    epic: position.epic,
    autoManaged,
    stage,
    trailingMode,
    healthScore,
    thesisStatus,
    lastEvaluatedAt: now,
    lastActionNote: prevState?.lastActionNote ?? 'Monitoring active Capital.com exposure',
    initialStopLevel: prevState?.initialStopLevel ?? position.stopLevel,
    initialProfitLevel: prevState?.initialProfitLevel ?? position.profitLevel,
  };

  const canModifyStops = instrument ? instrument.stopLimitEligible : true;
  const tradeable = !instrument?.marketStatus || instrument.marketStatus.toUpperCase() === 'TRADEABLE';

  if (!autoManaged || trailingMode === 'OFF' || !tradeable) {
    return {
      state: baseState,
      action: 'NONE',
      reason: !autoManaged ? 'Auto-management paused for position' : 'Instrument outside TRADEABLE session',
    };
  }

  // 1. Hypothesis Invalidation Exit when thesis strongly reversed & market abnormal or structural break
  if (
    thesisStatus === 'INVALIDATED' &&
    intelligence &&
    (intelligence.regime === 'ABNORMAL' || intelligence.indicators.marketStructure?.chochDetected)
  ) {
    const reason = `Hypothesis invalidated (health=${healthScore}/100, regime=${intelligence.regime}, bias=${intelligence.structureBias})`;
    return {
      state: { ...baseState, stage: 'EXIT', lastActionNote: reason },
      action: 'CLOSE_INVALIDATED',
      reason,
    };
  }

  // 2. Dynamic Trailing / Break-Even Protection
  if (canModifyStops && atr && atr > 0 && currentPrice > 0) {
    const trailDistance = Math.max(stopDistMin * 1.1, atr * atrTrailMultiplier);
    if (position.direction === 'BUY') {
      const candidateStop = stepRound(
        trailingMode === 'STRUCTURE' && intelligence?.indicators.marketStructure?.swingLow
          ? Math.max(
              intelligence.indicators.marketStructure.swingLow,
              currentPrice - trailDistance,
            )
          : currentPrice - trailDistance,
      );
      // Only tighten stop upward (never widen risk) and require a meaningful step above existing stop
      const minImprovement = Math.max(atr * 0.25, entry * 0.0005);
      const validBelowMarket = candidateStop < currentPrice - stopDistMin;
      const improvesStop =
        position.stopLevel === undefined
          ? candidateStop > entry - atr * 2.5
          : candidateStop > position.stopLevel + minImprovement;

      if (validBelowMarket && improvesStop && favorableMovePct >= 0.2) {
        const reason =
          candidateStop >= entry
            ? `Locked break-even/profit trail SL -> ${candidateStop} (ATR ${atr.toFixed(4)})`
            : `Tightened protective SL -> ${candidateStop} (+${favorableMovePct.toFixed(2)}% move)`;
        return {
          state: { ...baseState, stage: 'TRAIL', lastActionNote: reason },
          action: 'TIGHTEN_STOP',
          newStopLevel: candidateStop,
          newProfitLevel: position.profitLevel,
          reason,
        };
      }
    } else {
      const candidateStop = stepRound(
        trailingMode === 'STRUCTURE' && intelligence?.indicators.marketStructure?.swingHigh
          ? Math.min(
              intelligence.indicators.marketStructure.swingHigh,
              currentPrice + trailDistance,
            )
          : currentPrice + trailDistance,
      );
      const minImprovement = Math.max(atr * 0.25, entry * 0.0005);
      const validAboveMarket = candidateStop > currentPrice + stopDistMin;
      const improvesStop =
        position.stopLevel === undefined
          ? candidateStop < entry + atr * 2.5
          : candidateStop < position.stopLevel - minImprovement;

      if (validAboveMarket && improvesStop && favorableMovePct >= 0.2) {
        const reason =
          candidateStop <= entry
            ? `Locked break-even/profit trail SL -> ${candidateStop} (ATR ${atr.toFixed(4)})`
            : `Tightened protective SL -> ${candidateStop} (+${favorableMovePct.toFixed(2)}% move)`;
        return {
          state: { ...baseState, stage: 'TRAIL', lastActionNote: reason },
          action: 'TIGHTEN_STOP',
          newStopLevel: candidateStop,
          newProfitLevel: position.profitLevel,
          reason,
        };
      }
    }
  }

  return {
    state: baseState,
    action: 'NONE',
    reason: 'Stop & thesis within optimal tolerance',
  };
}
