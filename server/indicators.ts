import type {
  IndicatorSnapshot,
  OhlcCandle,
  OrderDirection,
  StrategyConfig,
} from '../src/types/trading.ts';

function computeEmaSeries(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const k = 2 / (period + 1);
  const result: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    result.push(values[i] * k + result[i - 1] * (1 - k));
  }
  return result;
}

function computeRsi(closes: number[], period: number): number | undefined {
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

function computeAtr(candles: OhlcCandle[], period: number): number | undefined {
  if (candles.length <= period) return undefined;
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
  if (trs.length < period) return undefined;
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return atr;
}

export function computeIndicatorSnapshot(
  candles: OhlcCandle[],
  params: StrategyConfig['parameters'],
): IndicatorSnapshot | null {
  if (candles.length < 5) return null;
  const closes = candles.map((c) => c.close);
  const lastPrice = closes[closes.length - 1];

  const fastSeries = computeEmaSeries(closes, Math.max(2, params.fastPeriod));
  const slowSeries = computeEmaSeries(closes, Math.max(3, params.slowPeriod));

  const ema12 = computeEmaSeries(closes, 12);
  const ema26 = computeEmaSeries(closes, 26);
  const macdSeries = ema12.map((v, idx) => v - ema26[idx]);
  const macdSignalSeries = computeEmaSeries(macdSeries, Math.max(2, params.macdSignalPeriod));

  const macdLine = macdSeries[macdSeries.length - 1];
  const macdSignal = macdSignalSeries[macdSignalSeries.length - 1];
  const macdHistogram = macdLine - macdSignal;

  const rsi = computeRsi(closes, Math.max(2, params.rsiPeriod));
  const atr = computeAtr(candles, Math.max(2, params.atrPeriod));

  const lookback = Math.min(candles.length - 1, Math.max(3, params.breakoutLookback));
  const priorSlice = candles.slice(candles.length - 1 - lookback, candles.length - 1);
  const channelHigh = priorSlice.length > 0 ? Math.max(...priorSlice.map((c) => c.high)) : undefined;
  const channelLow = priorSlice.length > 0 ? Math.min(...priorSlice.map((c) => c.low)) : undefined;

  return {
    lastPrice,
    emaFast: fastSeries[fastSeries.length - 1],
    emaSlow: slowSeries[slowSeries.length - 1],
    rsi,
    atr,
    macdLine,
    macdSignal,
    macdHistogram,
    channelHigh,
    channelLow,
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
  }

  return {
    direction: 'HOLD',
    reason: 'Insufficient candle history for indicator convergence',
    indicators: current,
  };
}
