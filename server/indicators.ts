import type {
  IndicatorSnapshot,
  MarketStructureSummary,
  OhlcCandle,
  OrderDirection,
  StrategyConfig,
  TimeframeIntelligenceSummary,
} from '../src/types/trading.ts';

export const INDICATOR_ENGINE_VERSION = '2.0.0';

export function computeSmaSeries(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const res: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    const denom = Math.min(i + 1, period);
    res.push(sum / denom);
  }
  return res;
}

export function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const k = 2 / (period + 1);
  const result: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    result.push(values[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

export function computeKama(values: number[], period = 10): number | undefined {
  if (values.length <= period + 1) return undefined;
  const fastSc = 2 / (2 + 1);
  const slowSc = 2 / (30 + 1);
  let kama = values[period];
  for (let i = period + 1; i < values.length; i++) {
    const change = Math.abs(values[i] - values[i - period]);
    let volatility = 0;
    for (let j = i - period + 1; j <= i; j++) {
      volatility += Math.abs(values[j] - values[j - 1]);
    }
    const er = volatility === 0 ? 0 : change / volatility;
    const sc = Math.pow(er * (fastSc - slowSc) + slowSc, 2);
    kama = kama + sc * (values[i] - kama);
  }
  return kama;
}

export function computeRsi(closes: number[], period: number): number | undefined {
  if (closes.length <= period) return undefined;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function computeAtrSeries(candles: OhlcCandle[], period: number): number[] {
  if (candles.length <= 1 || period <= 0) return [];
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose),
    );
    trs.push(tr);
  }
  if (trs.length < period) return [];
  const result: number[] = [];
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(atr);
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result.push(atr);
  }
  return result;
}

export function computeAtr(candles: OhlcCandle[], period: number): number | undefined {
  const series = computeAtrSeries(candles, period);
  return series.length > 0 ? series[series.length - 1] : undefined;
}

export function computeAdx(candles: OhlcCandle[], period = 14): number | undefined {
  if (candles.length < period * 2 + 2) return undefined;
  const trList: number[] = [];
  const plusDm: number[] = [];
  const minusDm: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close),
    );
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    trList.push(tr);
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }
  let trSmooth = trList.slice(0, period).reduce((a, b) => a + b, 0);
  let plusSmooth = plusDm.slice(0, period).reduce((a, b) => a + b, 0);
  let minusSmooth = minusDm.slice(0, period).reduce((a, b) => a + b, 0);
  const dxValues: number[] = [];

  for (let i = period; i < trList.length; i++) {
    trSmooth = trSmooth - trSmooth / period + trList[i];
    plusSmooth = plusSmooth - plusSmooth / period + plusDm[i];
    minusSmooth = minusSmooth - minusSmooth / period + minusDm[i];
    const plusDi = trSmooth > 0 ? (100 * plusSmooth) / trSmooth : 0;
    const minusDi = trSmooth > 0 ? (100 * minusSmooth) / trSmooth : 0;
    const denom = plusDi + minusDi;
    dxValues.push(denom > 0 ? (100 * Math.abs(plusDi - minusDi)) / denom : 0);
  }
  if (dxValues.length < period) return undefined;
  let adx = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxValues.length; i++) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }
  return adx;
}

export function computeStochastic(
  candles: OhlcCandle[],
  kPeriod = 14,
  dPeriod = 3,
): { k?: number; d?: number } {
  if (candles.length < kPeriod + dPeriod) return {};
  const kValues: number[] = [];
  for (let i = kPeriod - 1; i < candles.length; i++) {
    const slice = candles.slice(i - kPeriod + 1, i + 1);
    const hi = Math.max(...slice.map((c) => c.high));
    const lo = Math.min(...slice.map((c) => c.low));
    const k = hi === lo ? 50 : ((candles[i].close - lo) / (hi - lo)) * 100;
    kValues.push(k);
  }
  const dSlice = kValues.slice(-dPeriod);
  const d = dSlice.reduce((a, b) => a + b, 0) / dSlice.length;
  return { k: kValues[kValues.length - 1], d };
}

export function computeCci(candles: OhlcCandle[], period = 20): number | undefined {
  if (candles.length < period) return undefined;
  const slice = candles.slice(-period);
  const tps = slice.map((c) => (c.high + c.low + c.close) / 3);
  const smaTp = tps.reduce((a, b) => a + b, 0) / period;
  const meanDev = tps.reduce((acc, tp) => acc + Math.abs(tp - smaTp), 0) / period;
  if (meanDev === 0) return 0;
  return (tps[tps.length - 1] - smaTp) / (0.015 * meanDev);
}

export function computeBollinger(
  closes: number[],
  period = 20,
  stdDevMult = 2,
): { upper?: number; middle?: number; lower?: number; bandwidth?: number } {
  if (closes.length < period) return {};
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / period;
  const stdDev = Math.sqrt(variance);
  const upper = mean + stdDevMult * stdDev;
  const lower = mean - stdDevMult * stdDev;
  const bandwidth = mean > 0 ? ((upper - lower) / mean) * 100 : 0;
  return { upper, middle: mean, lower, bandwidth };
}

export function computeSupertrend(
  candles: OhlcCandle[],
  period = 10,
  multiplier = 3,
): { value?: number; direction?: 'UP' | 'DOWN' } {
  if (candles.length < period + 5) return {};
  const atrSeries = computeAtrSeries(candles, period);
  if (atrSeries.length === 0) return {};

  let finalUpper = 0;
  let finalLower = 0;
  let direction: 'UP' | 'DOWN' = 'UP';
  let supertrend = candles[candles.length - 1].close;

  const offset = candles.length - atrSeries.length;
  for (let i = 0; i < atrSeries.length; i++) {
    const c = candles[offset + i];
    const atr = atrSeries[i];
    const hl2 = (c.high + c.low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (i === 0) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      direction = c.close >= finalUpper ? 'UP' : 'DOWN';
      supertrend = direction === 'UP' ? finalLower : finalUpper;
      continue;
    }

    const prevClose = candles[offset + i - 1].close;
    finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

    if (direction === 'UP' && c.close < finalLower) {
      direction = 'DOWN';
    } else if (direction === 'DOWN' && c.close > finalUpper) {
      direction = 'UP';
    }
    supertrend = direction === 'UP' ? finalLower : finalUpper;
  }

  return { value: supertrend, direction };
}

export function computeObv(candles: OhlcCandle[]): number | undefined {
  if (candles.length < 2) return undefined;
  let obv = 0;
  for (let i = 1; i < candles.length; i++) {
    const vol = candles[i].volume > 0 ? candles[i].volume : 1;
    if (candles[i].close > candles[i - 1].close) obv += vol;
    else if (candles[i].close < candles[i - 1].close) obv -= vol;
  }
  return obv;
}

export function computeVwap(candles: OhlcCandle[], lookback = 50): number | undefined {
  if (candles.length === 0) return undefined;
  const slice = candles.slice(-Math.min(lookback, candles.length));
  let pv = 0;
  let volSum = 0;
  for (const c of slice) {
    const tp = (c.high + c.low + c.close) / 3;
    const v = c.volume > 0 ? c.volume : 1;
    pv += tp * v;
    volSum += v;
  }
  return volSum > 0 ? pv / volSum : undefined;
}

export function computeStatisticalMetrics(
  closes: number[],
  period = 20,
): { zScore?: number; rollingVolatility?: number } {
  if (closes.length < period + 1) return {};
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / period;
  const stdDev = Math.sqrt(variance);
  const zScore = stdDev > 0 ? (closes[closes.length - 1] - mean) / stdDev : 0;

  const returns: number[] = [];
  const retSlice = closes.slice(-(period + 1));
  for (let i = 1; i < retSlice.length; i++) {
    if (retSlice[i - 1] > 0) {
      returns.push((retSlice[i] - retSlice[i - 1]) / retSlice[i - 1]);
    }
  }
  if (returns.length === 0) return { zScore };
  const retMean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const retVar = returns.reduce((acc, r) => acc + Math.pow(r - retMean, 2), 0) / returns.length;
  return { zScore, rollingVolatility: Math.sqrt(retVar) * 100 };
}

export function computeMarketStructure(candles: OhlcCandle[]): MarketStructureSummary {
  if (candles.length < 15) {
    return { structureBias: 'NEUTRAL', bosDetected: false, chochDetected: false };
  }
  const swingHighs: Array<{ idx: number; price: number }> = [];
  const swingLows: Array<{ idx: number; price: number }> = [];

  for (let i = 2; i < candles.length - 2; i++) {
    const c = candles[i];
    if (
      c.high >= candles[i - 1].high &&
      c.high >= candles[i - 2].high &&
      c.high > candles[i + 1].high &&
      c.high > candles[i + 2].high
    ) {
      swingHighs.push({ idx: i, price: c.high });
    }
    if (
      c.low <= candles[i - 1].low &&
      c.low <= candles[i - 2].low &&
      c.low < candles[i + 1].low &&
      c.low < candles[i + 2].low
    ) {
      swingLows.push({ idx: i, price: c.low });
    }
  }

  const lastSwingHigh = swingHighs.length > 0 ? swingHighs[swingHighs.length - 1] : undefined;
  const prevSwingHigh = swingHighs.length > 1 ? swingHighs[swingHighs.length - 2] : undefined;
  const lastSwingLow = swingLows.length > 0 ? swingLows[swingLows.length - 1] : undefined;
  const prevSwingLow = swingLows.length > 1 ? swingLows[swingLows.length - 2] : undefined;

  const lastClose = candles[candles.length - 1].close;
  let structureBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';

  if (lastSwingHigh && prevSwingHigh && lastSwingLow && prevSwingLow) {
    if (lastSwingHigh.price > prevSwingHigh.price && lastSwingLow.price >= prevSwingLow.price) {
      structureBias = 'BULLISH';
    } else if (lastSwingLow.price < prevSwingLow.price && lastSwingHigh.price <= prevSwingHigh.price) {
      structureBias = 'BEARISH';
    }
  } else if (lastSwingHigh && lastClose > lastSwingHigh.price) {
    structureBias = 'BULLISH';
  } else if (lastSwingLow && lastClose < lastSwingLow.price) {
    structureBias = 'BEARISH';
  }

  const brokeHigh = Boolean(lastSwingHigh && lastClose > lastSwingHigh.price);
  const brokeLow = Boolean(lastSwingLow && lastClose < lastSwingLow.price);
  const bosDetected =
    (structureBias === 'BULLISH' && brokeHigh) || (structureBias === 'BEARISH' && brokeLow);
  const chochDetected =
    (structureBias === 'BULLISH' && brokeLow) || (structureBias === 'BEARISH' && brokeHigh);

  return {
    swingHigh: lastSwingHigh?.price,
    swingLow: lastSwingLow?.price,
    structureBias,
    bosDetected,
    chochDetected,
  };
}

export function computeIndicatorSnapshot(
  candles: OhlcCandle[],
  params: StrategyConfig['parameters'],
): IndicatorSnapshot | null {
  if (candles.length < 5) return null;
  const closes = candles.map((c) => c.close);
  const lastPrice = closes[closes.length - 1];

  const fastPeriod = Math.max(2, params.fastPeriod);
  const slowPeriod = Math.max(3, params.slowPeriod);
  const fastSeries = computeEmaSeries(closes, fastPeriod);
  const slowSeries = computeEmaSeries(closes, slowPeriod);
  const smaFastSeries = computeSmaSeries(closes, fastPeriod);
  const smaSlowSeries = computeSmaSeries(closes, slowPeriod);

  const ema12 = computeEmaSeries(closes, 12);
  const ema26 = computeEmaSeries(closes, 26);
  const macdSeries = ema12.map((v, idx) => v - ema26[idx]);
  const macdSignalSeries = computeEmaSeries(macdSeries, Math.max(2, params.macdSignalPeriod));

  const macdLine = macdSeries[macdSeries.length - 1];
  const macdSignal = macdSignalSeries[macdSignalSeries.length - 1];
  const macdHistogram = macdLine - macdSignal;

  const rsi = computeRsi(closes, Math.max(2, params.rsiPeriod));
  const atr = computeAtr(candles, Math.max(2, params.atrPeriod));
  const adx = computeAdx(candles, 14);
  const stoch = computeStochastic(candles, 14, 3);
  const cci = computeCci(candles, 20);
  const bb = computeBollinger(closes, params.bbPeriod ?? 20, params.bbStdDev ?? 2);
  const st = computeSupertrend(
    candles,
    params.supertrendPeriod ?? 10,
    params.supertrendMultiplier ?? 3,
  );
  const ema20Series = computeEmaSeries(closes, 20);
  const ema20 = ema20Series[ema20Series.length - 1];
  const keltnerUpper = atr !== undefined ? ema20 + 1.5 * atr : undefined;
  const keltnerLower = atr !== undefined ? ema20 - 1.5 * atr : undefined;

  const obv = computeObv(candles);
  const vwap = computeVwap(candles, 50);
  const kama = computeKama(closes, 10);
  const stats = computeStatisticalMetrics(closes, 20);
  const marketStructure = computeMarketStructure(candles);

  const lookback = Math.min(candles.length - 1, Math.max(3, params.breakoutLookback));
  const priorSlice = candles.slice(candles.length - 1 - lookback, candles.length - 1);
  const channelHigh = priorSlice.length > 0 ? Math.max(...priorSlice.map((c) => c.high)) : undefined;
  const channelLow = priorSlice.length > 0 ? Math.min(...priorSlice.map((c) => c.low)) : undefined;

  return {
    lastPrice,
    emaFast: fastSeries[fastSeries.length - 1],
    emaSlow: slowSeries[slowSeries.length - 1],
    smaFast: smaFastSeries[smaFastSeries.length - 1],
    smaSlow: smaSlowSeries[smaSlowSeries.length - 1],
    supertrend: st.value,
    supertrendDirection: st.direction,
    rsi,
    stochasticK: stoch.k,
    stochasticD: stoch.d,
    cci,
    atr,
    macdLine,
    macdSignal,
    macdHistogram,
    channelHigh,
    channelLow,
    bollingerUpper: bb.upper,
    bollingerMiddle: bb.middle,
    bollingerLower: bb.lower,
    bollingerBandwidth: bb.bandwidth,
    keltnerUpper,
    keltnerLower,
    vwap,
    obv,
    kama,
    zScore: stats.zScore,
    rollingVolatility: stats.rollingVolatility,
    adx,
    marketStructure,
    computedAt: Date.now(),
  };
}

export interface StrategyEvaluationResult {
  direction: OrderDirection | 'HOLD';
  reason: string;
  indicators: IndicatorSnapshot;
}

export function evaluateStrategy(
  strategy: StrategyConfig,
  candles: OhlcCandle[],
  multiTimeframe?: TimeframeIntelligenceSummary[],
): StrategyEvaluationResult | null {
  if (candles.length < 30) return null;
  const current = computeIndicatorSnapshot(candles, strategy.parameters);
  const previous = computeIndicatorSnapshot(candles.slice(0, -1), strategy.parameters);
  if (!current || !previous) return null;

  const { parameters } = strategy;

  switch (strategy.template) {
    case 'EMA_CROSSOVER': {
      if (
        current.emaFast !== undefined &&
        current.emaSlow !== undefined &&
        previous.emaFast !== undefined &&
        previous.emaSlow !== undefined
      ) {
        if (previous.emaFast <= previous.emaSlow && current.emaFast > current.emaSlow) {
          return {
            direction: 'BUY',
            reason: `EMA(${parameters.fastPeriod}) crossed above EMA(${parameters.slowPeriod}) (${current.emaFast.toFixed(4)} > ${current.emaSlow.toFixed(4)})`,
            indicators: current,
          };
        }
        if (previous.emaFast >= previous.emaSlow && current.emaFast < current.emaSlow) {
          return {
            direction: 'SELL',
            reason: `EMA(${parameters.fastPeriod}) crossed below EMA(${parameters.slowPeriod}) (${current.emaFast.toFixed(4)} < ${current.emaSlow.toFixed(4)})`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `EMA spread ${(current.emaFast - current.emaSlow).toFixed(5)} · awaiting crossover`,
          indicators: current,
        };
      }
      break;
    }

    case 'RSI_MEAN_REVERSION': {
      if (current.rsi !== undefined && previous.rsi !== undefined) {
        if (previous.rsi <= parameters.rsiOversold && current.rsi > parameters.rsiOversold) {
          return {
            direction: 'BUY',
            reason: `RSI(${parameters.rsiPeriod}) recovered above oversold ${parameters.rsiOversold} (${current.rsi.toFixed(1)})`,
            indicators: current,
          };
        }
        if (previous.rsi >= parameters.rsiOverbought && current.rsi < parameters.rsiOverbought) {
          return {
            direction: 'SELL',
            reason: `RSI(${parameters.rsiPeriod}) rejected from overbought ${parameters.rsiOverbought} (${current.rsi.toFixed(1)})`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `RSI(${parameters.rsiPeriod}) at ${current.rsi.toFixed(1)} · neutral range`,
          indicators: current,
        };
      }
      break;
    }

    case 'ATR_BREAKOUT': {
      if (
        current.channelHigh !== undefined &&
        current.channelLow !== undefined &&
        current.atr !== undefined
      ) {
        const buffer = current.atr * (parameters.atrMultiplier * 0.15);
        if (current.lastPrice > current.channelHigh + buffer) {
          return {
            direction: 'BUY',
            reason: `Upward channel breakout above ${current.channelHigh.toFixed(4)} with ATR(${parameters.atrPeriod}) ${current.atr.toFixed(4)}`,
            indicators: current,
          };
        }
        if (current.lastPrice < current.channelLow - buffer) {
          return {
            direction: 'SELL',
            reason: `Downward channel breakdown below ${current.channelLow.toFixed(4)} with ATR(${parameters.atrPeriod}) ${current.atr.toFixed(4)}`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `Price inside ${parameters.breakoutLookback}-bar range [${current.channelLow.toFixed(4)} .. ${current.channelHigh.toFixed(4)}]`,
          indicators: current,
        };
      }
      break;
    }

    case 'MACD_MOMENTUM': {
      if (
        current.macdHistogram !== undefined &&
        previous.macdHistogram !== undefined &&
        current.macdLine !== undefined
      ) {
        if (previous.macdHistogram <= 0 && current.macdHistogram > 0) {
          return {
            direction: 'BUY',
            reason: `MACD histogram flipped positive (${current.macdHistogram.toFixed(5)})`,
            indicators: current,
          };
        }
        if (previous.macdHistogram >= 0 && current.macdHistogram < 0) {
          return {
            direction: 'SELL',
            reason: `MACD histogram flipped negative (${current.macdHistogram.toFixed(5)})`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `MACD hist ${current.macdHistogram.toFixed(5)} · momentum steady`,
          indicators: current,
        };
      }
      break;
    }

    case 'PULLBACK_TREND': {
      if (
        current.emaFast !== undefined &&
        current.emaSlow !== undefined &&
        current.rsi !== undefined &&
        previous.rsi !== undefined
      ) {
        const uptrend = current.emaFast > current.emaSlow && current.supertrendDirection !== 'DOWN';
        const downtrend = current.emaFast < current.emaSlow && current.supertrendDirection !== 'UP';
        if (uptrend && previous.rsi < 45 && current.rsi >= 45 && current.lastPrice > current.emaFast) {
          return {
            direction: 'BUY',
            reason: `Bullish pullback continuation: EMA(${parameters.fastPeriod})>${parameters.slowPeriod} & RSI reclaimed 45 (${current.rsi.toFixed(1)})`,
            indicators: current,
          };
        }
        if (downtrend && previous.rsi > 55 && current.rsi <= 55 && current.lastPrice < current.emaFast) {
          return {
            direction: 'SELL',
            reason: `Bearish pullback continuation: EMA(${parameters.fastPeriod})<${parameters.slowPeriod} & RSI rejected below 55 (${current.rsi.toFixed(1)})`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `Pullback monitor · trend=${uptrend ? 'UP' : downtrend ? 'DOWN' : 'FLAT'}, RSI=${current.rsi.toFixed(1)}`,
          indicators: current,
        };
      }
      break;
    }

    case 'VOLATILITY_SQUEEZE': {
      if (
        previous.bollingerUpper !== undefined &&
        previous.bollingerLower !== undefined &&
        previous.keltnerUpper !== undefined &&
        previous.keltnerLower !== undefined &&
        current.bollingerUpper !== undefined &&
        current.bollingerLower !== undefined
      ) {
        const wasSqueezed =
          previous.bollingerUpper < previous.keltnerUpper &&
          previous.bollingerLower > previous.keltnerLower;
        if (wasSqueezed && current.lastPrice > current.bollingerUpper) {
          return {
            direction: 'BUY',
            reason: `Bollinger/Keltner volatility squeeze fired upside above ${current.bollingerUpper.toFixed(4)}`,
            indicators: current,
          };
        }
        if (wasSqueezed && current.lastPrice < current.bollingerLower) {
          return {
            direction: 'SELL',
            reason: `Bollinger/Keltner volatility squeeze fired downside below ${current.bollingerLower.toFixed(4)}`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `BB bandwidth ${(current.bollingerBandwidth ?? 0).toFixed(2)}% · ${wasSqueezed ? 'squeeze active' : 'no squeeze release'}`,
          indicators: current,
        };
      }
      break;
    }

    case 'MULTI_TIMEFRAME': {
      const mtf = multiTimeframe ?? [];
      const htfBullish = mtf.some(
        (m) => (m.resolution === 'HOUR' || m.resolution === 'HOUR_4') && m.trend === 'BULLISH',
      );
      const htfBearish = mtf.some(
        (m) => (m.resolution === 'HOUR' || m.resolution === 'HOUR_4') && m.trend === 'BEARISH',
      );
      if (
        current.emaFast !== undefined &&
        current.emaSlow !== undefined &&
        current.macdHistogram !== undefined
      ) {
        if (
          (mtf.length === 0 || htfBullish) &&
          current.emaFast > current.emaSlow &&
          current.macdHistogram > 0 &&
          current.supertrendDirection === 'UP'
        ) {
          return {
            direction: 'BUY',
            reason: `Multi-timeframe bullish confluence (Supertrend UP + EMA + MACD + HTF alignment)`,
            indicators: current,
          };
        }
        if (
          (mtf.length === 0 || htfBearish) &&
          current.emaFast < current.emaSlow &&
          current.macdHistogram < 0 &&
          current.supertrendDirection === 'DOWN'
        ) {
          return {
            direction: 'SELL',
            reason: `Multi-timeframe bearish confluence (Supertrend DOWN + EMA + MACD + HTF alignment)`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `Awaiting multi-timeframe alignment (Supertrend=${current.supertrendDirection ?? 'N/A'})`,
          indicators: current,
        };
      }
      break;
    }

    case 'AI_ASSISTED': {
      // Deterministic quantitative core with structure + z-score + supertrend confluence;
      // AI Intelligence remains strictly advisory and never bypasses Central Risk Engine.
      if (
        current.supertrendDirection &&
        current.rsi !== undefined &&
        current.zScore !== undefined &&
        current.marketStructure
      ) {
        if (
          current.supertrendDirection === 'UP' &&
          current.marketStructure.structureBias === 'BULLISH' &&
          current.rsi > 48 &&
          current.rsi < 70 &&
          current.zScore > -0.5 &&
          current.zScore < 2.1
        ) {
          return {
            direction: 'BUY',
            reason: `Quantitative AI-assisted regime setup: Bullish BOS/Supertrend (RSI ${current.rsi.toFixed(1)}, Z=${current.zScore.toFixed(2)})`,
            indicators: current,
          };
        }
        if (
          current.supertrendDirection === 'DOWN' &&
          current.marketStructure.structureBias === 'BEARISH' &&
          current.rsi < 52 &&
          current.rsi > 30 &&
          current.zScore < 0.5 &&
          current.zScore > -2.1
        ) {
          return {
            direction: 'SELL',
            reason: `Quantitative AI-assisted regime setup: Bearish BOS/Supertrend (RSI ${current.rsi.toFixed(1)}, Z=${current.zScore.toFixed(2)})`,
            indicators: current,
          };
        }
        return {
          direction: 'HOLD',
          reason: `AI-assisted quantitative monitor · structure=${current.marketStructure.structureBias}, Z=${current.zScore.toFixed(2)}`,
          indicators: current,
        };
      }
      break;
    }
  }

  return {
    direction: 'HOLD',
    reason: 'Insufficient candle history for indicator convergence',
    indicators: current,
  };
}
