import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import type {
  ChartResolution,
  LiveQuote,
  MarketInstrument,
  OhlcCandle,
} from '../types/trading';

interface LiveChartProps {
  epic: string | null;
  instrument: MarketInstrument | null;
  quote: LiveQuote | null;
  resolution: ChartResolution;
  candles: OhlcCandle[];
  loading: boolean;
  onChangeResolution: (resolution: ChartResolution) => void;
}

const RESOLUTIONS: Array<{ id: ChartResolution; label: string }> = [
  { id: 'MINUTE', label: '1m' },
  { id: 'MINUTE_5', label: '5m' },
  { id: 'MINUTE_15', label: '15m' },
  { id: 'MINUTE_30', label: '30m' },
  { id: 'HOUR', label: '1H' },
  { id: 'HOUR_4', label: '4H' },
  { id: 'DAY', label: '1D' },
  { id: 'WEEK', label: '1W' },
];

function calcEma(candles: OhlcCandle[], period: number): Array<{ time: Time; value: number }> {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let ema = candles[0].close;
  const out: Array<{ time: Time; value: number }> = [];
  for (let i = 0; i < candles.length; i++) {
    ema = i === 0 ? candles[0].close : candles[i].close * k + ema * (1 - k);
    out.push({ time: candles[i].time as Time, value: ema });
  }
  return out;
}

function formatPrice(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1000) return value.toFixed(2);
  if (value >= 10) return value.toFixed(3);
  return value.toFixed(5);
}

export const LiveChart: React.FC<LiveChartProps> = ({
  epic,
  instrument,
  quote,
  resolution,
  candles,
  loading,
  onChangeResolution,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const emaFastRef = useRef<ISeriesApi<'Line'> | null>(null);
  const emaSlowRef = useRef<ISeriesApi<'Line'> | null>(null);
  const [showEma, setShowEma] = useState(true);

  const liveBid = quote?.bid ?? instrument?.bid;
  const liveOffer = quote?.offer ?? instrument?.offer;
  const spread =
    liveBid !== undefined && liveOffer !== undefined ? Math.max(0, liveOffer - liveBid) : undefined;

  // Create chart instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0F172A' },
        textColor: '#94A3B8',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(148, 163, 184, 0.06)' },
        horzLines: { color: 'rgba(148, 163, 184, 0.06)' },
      },
      crosshair: {
        vertLine: { color: 'rgba(59, 130, 246, 0.4)' },
        horzLine: { color: 'rgba(59, 130, 246, 0.4)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
      },
      timeScale: {
        borderColor: 'rgba(148, 163, 184, 0.14)',
        timeVisible: true,
        secondsVisible: false,
      },
      autoSize: true,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#16A34A',
      downColor: '#DC2626',
      borderUpColor: '#16A34A',
      borderDownColor: '#DC2626',
      wickUpColor: '#16A34A',
      wickDownColor: '#DC2626',
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: 'rgba(59, 130, 246, 0.25)',
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const emaFast = chart.addSeries(LineSeries, {
      color: '#38BDF8',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const emaSlow = chart.addSeries(LineSeries, {
      color: '#F59E0B',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    emaFastRef.current = emaFast;
    emaSlowRef.current = emaSlow;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      emaFastRef.current = null;
      emaSlowRef.current = null;
    };
  }, []);

  const precision = useMemo(() => {
    const sample = candles[candles.length - 1]?.close ?? liveBid ?? 1;
    if (sample >= 1000) return 2;
    if (sample >= 10) return 3;
    return 5;
  }, [candles, liveBid]);

  // Update series data when candles or EMA visibility changes
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const emaFast = emaFastRef.current;
    const emaSlow = emaSlowRef.current;
    if (!candleSeries || !volumeSeries || !emaFast || !emaSlow) return;

    const minMove = Number((1 / Math.pow(10, precision)).toFixed(precision));
    candleSeries.applyOptions({
      priceFormat: { type: 'price', precision, minMove },
    });

    if (candles.length === 0) {
      candleSeries.setData([]);
      volumeSeries.setData([]);
      emaFast.setData([]);
      emaSlow.setData([]);
      return;
    }

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );

    volumeSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(22, 163, 74, 0.25)' : 'rgba(220, 38, 38, 0.25)',
      })),
    );

    if (showEma) {
      emaFast.setData(calcEma(candles, 9));
      emaSlow.setData(calcEma(candles, 21));
    } else {
      emaFast.setData([]);
      emaSlow.setData([]);
    }
  }, [candles, precision, showEma]);

  return (
    <div className="flex h-full flex-col rounded-md border border-slate-400/15 bg-[#0F172A]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-400/15 px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-3 min-w-0">
          <h2 className="font-display text-base font-semibold text-slate-100 whitespace-nowrap">
            {instrument?.instrumentName ?? epic ?? 'Select Instrument'}
          </h2>
          {epic && (
            <span className="font-mono text-xs text-slate-400">
              {epic} · {instrument?.instrumentType ?? 'CFD'} · {instrument?.marketStatus ?? 'LIVE'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            <span className="text-slate-400">
              Bid <span className="text-slate-100">{formatPrice(liveBid)}</span>
            </span>
            <span className="text-slate-400">
              Ask <span className="text-slate-100">{formatPrice(liveOffer)}</span>
            </span>
            <span className="text-slate-400">
              Spread <span className="text-blue-400">{formatPrice(spread)}</span>
            </span>
          </div>

          <div className="flex items-center gap-1 rounded border border-slate-400/15 bg-[#0B1120] p-0.5">
            {RESOLUTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChangeResolution(r.id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  resolution === r.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              showEma
                ? 'border-blue-500/40 bg-blue-950/30 text-blue-300'
                : 'border-slate-400/20 text-slate-400 hover:text-slate-200'
            }`}
          >
            EMA 9 / 21
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-[340px]">
        <div ref={containerRef} className="h-full w-full" />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0F172A]/75 text-xs text-slate-300">
            Loading live Capital.com OHLC candles...
          </div>
        )}
        {!loading && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            Select an instrument to stream live Capital.com price history.
          </div>
        )}
      </div>
    </div>
  );
};
