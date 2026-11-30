import type {
  ChartResolution,
  ClientSentiment,
  CorrelationPair,
  LiveQuote,
  MarketInstrument,
  MarketIntelligenceReport,
  MarketRegimeType,
  OhlcCandle,
  StrategyParameters,
  TimeframeIntelligenceSummary,
} from '../src/types/trading.ts';
import { computeIndicatorSnapshot } from './indicators.ts';

const DEFAULT_PARAMS: StrategyParameters = {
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

export function classifyMarketRegime(params: {
  candles: OhlcCandle[];
  quote?: LiveQuote;
  instrument?: MarketInstrument;
}): {
  regime: MarketRegimeType;
  confidence: number;
  trendDirection: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  trendStrength: number;
  volatilityState: 'LOW' | 'NORMAL' | 'HIGH' | 'EXTREME';
  atrPct: number;
  zScore: number;
  momentumScore: number;
  anomalies: string[];
  supportLevels: number[];
  resistanceLevels: number[];
  indicators: NonNullable<ReturnType<typeof computeIndicatorSnapshot>>;
} | null {
  const { candles, quote, instrument } = params;
  if (candles.length < 30) return null;
  const ind = computeIndicatorSnapshot(candles, DEFAULT_PARAMS);
  if (!ind) return null;

  const lastPrice = ind.lastPrice;
  const atrPct = ind.atr && lastPrice > 0 ? (ind.atr / lastPrice) * 100 : 0;
  const zScore = ind.zScore ?? 0;
  const adx = ind.adx ?? 18;
  const spreadPct =
    quote?.spreadPct ??
    (instrument?.bid && instrument?.offer && instrument.bid > 0
      ? ((instrument.offer - instrument.bid) / instrument.bid) * 100
      : 0);

  const anomalies: string[] = [];
  if (Math.abs(zScore) >= 2.75) {
    anomalies.push(`Statistical price spike detected (Z-Score ${zScore.toFixed(2)})`);
  }
  if (spreadPct > 0.6) {
    anomalies.push(`Elevated bid/ask spread (${spreadPct.toFixed(2)}%) indicating thin liquidity`);
  }
  if (ind.marketStructure?.chochDetected) {
    anomalies.push(`Market structure Change-of-Character (CHoCH) detected`);
  }
  if (instrument && instrument.marketStatus && instrument.marketStatus.toUpperCase() !== 'TRADEABLE') {
    anomalies.push(`Capital.com market status is ${instrument.marketStatus}`);
  }

  let volatilityState: 'LOW' | 'NORMAL' | 'HIGH' | 'EXTREME' = 'NORMAL';
  if (atrPct >= 1.8 || (ind.rollingVolatility ?? 0) >= 1.8) volatilityState = 'EXTREME';
  else if (atrPct >= 0.9 || (ind.rollingVolatility ?? 0) >= 0.9) volatilityState = 'HIGH';
  else if (atrPct <= 0.18 && (ind.bollingerBandwidth ?? 1) <= 0.8) volatilityState = 'LOW';

  let trendDirection: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
  if (ind.emaFast !== undefined && ind.emaSlow !== undefined) {
    if (ind.emaFast > ind.emaSlow && ind.supertrendDirection === 'UP') trendDirection = 'BULLISH';
    else if (ind.emaFast < ind.emaSlow && ind.supertrendDirection === 'DOWN') trendDirection = 'BEARISH';
  }

  const trendStrength = Math.min(100, Math.round(adx * 2.2));
  const rsiComponent = ind.rsi !== undefined ? (ind.rsi - 50) * 1.4 : 0;
  const macdComponent =
    ind.macdHistogram !== undefined && lastPrice > 0
      ? Math.max(-30, Math.min(30, (ind.macdHistogram / lastPrice) * 10000))
      : 0;
  const momentumScore = Math.max(-100, Math.min(100, Math.round(rsiComponent + macdComponent)));

  let regime: MarketRegimeType = 'RANGING';
  let confidence = 65;

  if (Math.abs(zScore) >= 2.8 || spreadPct > 0.85) {
    regime = 'ABNORMAL';
    confidence = 86;
  } else if (ind.marketStructure?.chochDetected && Math.abs(zScore) >= 1.3) {
    regime = 'REVERSAL';
    confidence = 78;
  } else if (volatilityState === 'EXTREME') {
    regime = 'HIGH_VOLATILITY';
    confidence = 82;
  } else if (adx >= 24 && trendDirection !== 'NEUTRAL') {
    regime = 'TRENDING';
    confidence = Math.min(95, Math.round(55 + adx));
  } else if (volatilityState === 'HIGH') {
    regime = 'HIGH_VOLATILITY';
    confidence = 76;
  } else if (volatilityState === 'LOW') {
    regime = 'LOW_VOLATILITY';
    confidence = 74;
  } else {
    regime = 'RANGING';
    confidence = 70;
  }

  // Support & Resistance clustering from recent swings & channels
  const recent = candles.slice(-40);
  const supportCandidates = [
    ind.channelLow,
    ind.bollingerLower,
    ind.marketStructure?.swingLow,
    Math.min(...recent.map((c) => c.low)),
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const resistanceCandidates = [
    ind.channelHigh,
    ind.bollingerUpper,
    ind.marketStructure?.swingHigh,
    Math.max(...recent.map((c) => c.high)),
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const dedupeSorted = (vals: number[]) =>
    Array.from(new Set(vals.map((v) => Number(v.toFixed(5))))).sort((a, b) => a - b);

  return {
    regime,
    confidence,
    trendDirection,
    trendStrength,
    volatilityState,
    atrPct: Number(atrPct.toFixed(4)),
    zScore: Number(zScore.toFixed(3)),
    momentumScore,
    anomalies,
    supportLevels: dedupeSorted(supportCandidates).slice(0, 3),
    resistanceLevels: dedupeSorted(resistanceCandidates).slice(-3),
    indicators: ind,
  };
}

export function buildMarketIntelligenceReport(params: {
  epic: string;
  resolution: ChartResolution;
  candles: OhlcCandle[];
  candlesByResolution?: Array<{ resolution: ChartResolution; candles: OhlcCandle[] }>;
  quote?: LiveQuote;
  instrument?: MarketInstrument;
  sentiment?: ClientSentiment | null;
}): MarketIntelligenceReport | null {
  const core = classifyMarketRegime({
    candles: params.candles,
    quote: params.quote,
    instrument: params.instrument,
  });
  if (!core) return null;

  const multiTimeframe: TimeframeIntelligenceSummary[] = [];
  for (const tf of params.candlesByResolution ?? []) {
    const sub = classifyMarketRegime({ candles: tf.candles });
    if (sub) {
      multiTimeframe.push({
        resolution: tf.resolution,
        trend: sub.trendDirection,
        rsi: sub.indicators.rsi !== undefined ? Number(sub.indicators.rsi.toFixed(1)) : undefined,
        regime: sub.regime,
      });
    }
  }

  const marketStatus = params.instrument?.marketStatus ?? 'UNKNOWN';
  return {
    epic: params.epic,
    resolution: params.resolution,
    timestamp: Date.now(),
    regime: core.regime,
    confidence: core.confidence,
    trendDirection: core.trendDirection,
    trendStrength: core.trendStrength,
    volatilityState: core.volatilityState,
    atrPct: core.atrPct,
    zScore: core.zScore,
    momentumScore: core.momentumScore,
    supportLevels: core.supportLevels,
    resistanceLevels: core.resistanceLevels,
    structureBias: core.indicators.marketStructure?.structureBias ?? 'NEUTRAL',
    marketStatus,
    tradeableNow: marketStatus.toUpperCase() === 'TRADEABLE',
    liquiditySpreadPct: Number((params.quote?.spreadPct ?? 0).toFixed(4)),
    sentimentLongPct: params.sentiment?.longPositionPercentage,
    sentimentShortPct: params.sentiment?.shortPositionPercentage,
    anomalies: core.anomalies,
    multiTimeframe,
    indicators: core.indicators,
  };
}

export function computeCrossAssetCorrelations(
  candleMap: Map<string, OhlcCandle[]>,
  epics: string[],
  resolution: ChartResolution,
): CorrelationPair[] {
  const returnsByEpic = new Map<string, number[]>();
  for (const epic of epics) {
    const series = candleMap.get(`${epic}::${resolution}`);
    if (!series || series.length < 25) continue;
    const tail = series.slice(-40);
    const rets: number[] = [];
    for (let i = 1; i < tail.length; i++) {
      if (tail[i - 1].close > 0) {
        rets.push((tail[i].close - tail[i - 1].close) / tail[i - 1].close);
      }
    }
    if (rets.length >= 15) returnsByEpic.set(epic, rets);
  }

  const pairs: CorrelationPair[] = [];
  const activeEpics = Array.from(returnsByEpic.keys());
  for (let i = 0; i < activeEpics.length; i++) {
    for (let j = i + 1; j < activeEpics.length; j++) {
      const a = activeEpics[i];
      const b = activeEpics[j];
      const ra = returnsByEpic.get(a)!;
      const rb = returnsByEpic.get(b)!;
      const len = Math.min(ra.length, rb.length);
      const sa = ra.slice(-len);
      const sb = rb.slice(-len);
      const meanA = sa.reduce((x, y) => x + y, 0) / len;
      const meanB = sb.reduce((x, y) => x + y, 0) / len;
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let k = 0; k < len; k++) {
        const da = sa[k] - meanA;
        const db = sb[k] - meanB;
        num += da * db;
        denA += da * da;
        denB += db * db;
      }
      const denom = Math.sqrt(denA * denB);
      const corr = denom > 0 ? num / denom : 0;
      pairs.push({
        epicA: a,
        epicB: b,
        correlation: Number(corr.toFixed(3)),
      });
    }
  }
  return pairs.sort((x, y) => Math.abs(y.correlation) - Math.abs(x.correlation)).slice(0, 15);
}
