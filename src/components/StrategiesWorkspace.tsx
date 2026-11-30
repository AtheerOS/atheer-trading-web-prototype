import React, { useState } from 'react';
import { BarChart3, Plus, Power, ShieldAlert, Trash2 } from 'lucide-react';
import type {
  ChartResolution,
  StrategyConfig,
  StrategyTemplateId,
  WorkspaceSnapshot,
} from '../types/trading';
import {
  createStrategy,
  deleteStrategy,
  runStrategyBacktestApi,
  setStrategyArmed,
  updateStrategy,
} from '../lib/api';

interface StrategiesWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  onStrategiesChanged: () => void;
  onStrategyDeleted?: (id: string) => void;
}

const TEMPLATES: Array<{ id: StrategyTemplateId; label: string; desc: string }> = [
  {
    id: 'EMA_CROSSOVER',
    label: 'EMA Adaptive Trend Crossover',
    desc: 'Detects Fast/Slow EMA crossovers on live OHLC bars with percentage SL/TP framing.',
  },
  {
    id: 'RSI_MEAN_REVERSION',
    label: 'RSI Mean Reversion',
    desc: 'Executes recovery entries when Wilder RSI exits oversold or overbought thresholds.',
  },
  {
    id: 'ATR_BREAKOUT',
    label: 'ATR Volatility Breakout',
    desc: 'Triggers directional entries when price breaks N-bar range confirmed by ATR buffer.',
  },
  {
    id: 'MACD_MOMENTUM',
    label: 'MACD Histogram Momentum',
    desc: 'Captures impulse shifts when MACD histogram crosses zero on live Capital.com bars.',
  },
  {
    id: 'PULLBACK_TREND',
    label: 'Pullback Trend Continuation',
    desc: 'Enters trend pullbacks aligned with Supertrend and RSI momentum reclaim.',
  },
  {
    id: 'VOLATILITY_SQUEEZE',
    label: 'Bollinger/Keltner Volatility Squeeze',
    desc: 'Detects compression release when Bollinger Bands expand outside Keltner Channels.',
  },
  {
    id: 'MULTI_TIMEFRAME',
    label: 'Multi-Timeframe Confluence',
    desc: 'Requires higher-timeframe directional bias + Supertrend + EMA/MACD alignment.',
  },
  {
    id: 'AI_ASSISTED',
    label: 'AI-Assisted Quantitative Regime',
    desc: 'Combines Market Structure BOS, Z-Score bounds, and Supertrend with Risk Engine gating.',
  },
];

export const StrategiesWorkspace: React.FC<StrategiesWorkspaceProps> = ({
  snapshot,
  onStrategiesChanged,
  onStrategyDeleted,
}) => {
  const availableEpics = Object.keys(snapshot.instruments);
  const [showBuilder, setShowBuilder] = useState(false);

  const [name, setName] = useState('Momentum Alpha v1');
  const [template, setTemplate] = useState<StrategyTemplateId>('EMA_CROSSOVER');
  const [epic, setEpic] = useState(availableEpics[0] ?? 'EURUSD');
  const [resolution, setResolution] = useState<ChartResolution>('MINUTE_15');
  const [orderSize, setOrderSize] = useState('0.1');
  const [maxCapitalExposure, setMaxCapitalExposure] = useState('15000');
  const [fastPeriod, setFastPeriod] = useState('9');
  const [slowPeriod, setSlowPeriod] = useState('21');
  const [stopDistancePct, setStopDistancePct] = useState('0.75');
  const [takeProfitPct, setTakeProfitPct] = useState('1.5');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await createStrategy({
        name,
        template,
        epic: epic.trim().toUpperCase(),
        resolution,
        orderSize: Number(orderSize),
        maxCapitalExposure: Number(maxCapitalExposure),
        parameters: {
          fastPeriod: Number(fastPeriod),
          slowPeriod: Number(slowPeriod),
          stopDistancePct: Number(stopDistancePct),
          takeProfitPct: Number(takeProfitPct),
        },
      });
      setShowBuilder(false);
      onStrategiesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create strategy');
    }
  };

  const handleToggleEnabled = async (s: StrategyConfig) => {
    setBusyId(s.id);
    setError(null);
    try {
      await updateStrategy(s.id, { enabled: !s.enabled });
      onStrategiesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update strategy');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArm = async (s: StrategyConfig) => {
    setBusyId(s.id);
    setError(null);
    try {
      await setStrategyArmed(s.id, !s.armed);
      onStrategiesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to arm strategy');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteStrategy(id);
      onStrategyDeleted?.(id);
      onStrategiesChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleRunBacktest = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await runStrategyBacktestApi(id);
      onStrategiesChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Algorithmic Strategy Studio
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Strategies evaluate live Capital.com OHLC candles continuously. Explicit manual arming
            and Central Risk Engine clearance are required before orders route to Capital.com.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBuilder((v) => !v)}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          {showBuilder ? 'Close Builder' : 'New Strategy'}
        </button>
      </div>

      {snapshot.riskPolicy.killSwitchActive && (
        <div className="flex items-center gap-2.5 rounded-md border border-red-500/35 bg-red-950/30 px-4 py-3 text-xs text-red-200">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          Global Kill Switch is active. All strategies are disarmed and cannot be armed until risk
          is cleared.
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      {showBuilder && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4"
        >
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Configure Scalable Strategy
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Strategy Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Algorithm Template</label>
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value as StrategyTemplateId)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 text-xs text-slate-100"
              >
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Instrument Epic</label>
              <input
                type="text"
                list="capital-epics-list"
                required
                value={epic}
                onChange={(e) => setEpic(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
              <datalist id="capital-epics-list">
                {availableEpics.map((ep) => (
                  <option key={ep} value={ep} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Candle Resolution</label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ChartResolution)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 text-xs text-slate-100"
              >
                <option value="MINUTE">1 Minute</option>
                <option value="MINUTE_5">5 Minutes</option>
                <option value="MINUTE_15">15 Minutes</option>
                <option value="MINUTE_30">30 Minutes</option>
                <option value="HOUR">1 Hour</option>
                <option value="HOUR_4">4 Hours</option>
                <option value="DAY">Daily</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Order Size</label>
              <input
                type="number"
                step="any"
                min="0.001"
                required
                value={orderSize}
                onChange={(e) => setOrderSize(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Capital Exposure</label>
              <input
                type="number"
                step="any"
                min="100"
                required
                value={maxCapitalExposure}
                onChange={(e) => setMaxCapitalExposure(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Fast EMA / Lookback</label>
              <input
                type="number"
                min="2"
                required
                value={fastPeriod}
                onChange={(e) => setFastPeriod(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Slow EMA Period</label>
              <input
                type="number"
                min="3"
                required
                value={slowPeriod}
                onChange={(e) => setSlowPeriod(e.target.value)}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Stop Loss %</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  required
                  value={stopDistancePct}
                  onChange={(e) => setStopDistancePct(e.target.value)}
                  className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Take Profit %</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  required
                  value={takeProfitPct}
                  onChange={(e) => setTakeProfitPct(e.target.value)}
                  className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="rounded border border-slate-400/20 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#162033]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              Deploy Strategy (Disarmed)
            </button>
          </div>
        </form>
      )}

      {/* Strategy Cards Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {snapshot.strategies.map((s) => {
          const ind = s.lastIndicator;
          return (
            <div
              key={s.id}
              className="rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-400/15 pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-100">
                    {s.name} <span className="font-mono text-xs text-slate-500">v{s.version ?? 1}</span>
                  </h3>
                  <div className="mt-1 font-mono text-xs text-slate-400">
                    {s.epic} · {s.resolution} · {s.template} · Size {s.orderSize}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => void handleRunBacktest(s.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-400/20 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E293B] whitespace-nowrap disabled:opacity-45"
                  >
                    <BarChart3 className="h-3.5 w-3.5 text-blue-400" />
                    Backtest
                  </button>

                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => void handleToggleEnabled(s)}
                    className={`rounded border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      s.enabled
                        ? 'border-blue-500/40 bg-blue-950/30 text-blue-300'
                        : 'border-slate-400/20 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {s.enabled ? 'Evaluating Live' : 'Paused'}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === s.id || snapshot.riskPolicy.killSwitchActive}
                    onClick={() => void handleToggleArm(s)}
                    className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-45 ${
                      s.armed
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'border border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {s.armed ? 'Armed · Auto-Routing' : 'Disarmed · Arm'}
                  </button>

                  <button
                    type="button"
                    aria-label="Delete strategy"
                    onClick={() => void handleDelete(s.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-slate-400">Last Price</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    {ind ? ind.lastPrice.toFixed(4) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">EMA Fast / Slow</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                    {ind?.emaFast !== undefined && ind?.emaSlow !== undefined
                      ? `${ind.emaFast.toFixed(3)} / ${ind.emaSlow.toFixed(3)}`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">RSI ({s.parameters.rsiPeriod})</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                    {ind?.rsi !== undefined ? ind.rsi.toFixed(1) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Orchestrator</div>
                  <div
                    className={`mt-0.5 font-mono font-medium ${
                      s.orchestratorStatus === 'ELIGIBLE'
                        ? 'text-emerald-400'
                        : s.orchestratorStatus === 'AUTO_SUSPENDED'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {s.orchestratorStatus ?? 'ELIGIBLE'}
                  </div>
                </div>
              </div>

              {s.lastBacktest && (
                <div className="grid grid-cols-2 gap-2 rounded border border-slate-400/15 bg-[#0B1120] px-3 py-2 font-mono text-[11px] tabular-nums sm:grid-cols-5">
                  <div>
                    <span className="text-slate-500">Trades </span>
                    <span className="text-slate-200">{s.lastBacktest.totalTrades}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Win% </span>
                    <span className="text-slate-200">{s.lastBacktest.winRatePct}%</span>
                  </div>
                  <div>
                    <span className="text-slate-500">PF </span>
                    <span className="text-slate-200">{s.lastBacktest.profitFactor}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Ret </span>
                    <span
                      className={
                        s.lastBacktest.netReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }
                    >
                      {s.lastBacktest.netReturnPct >= 0 ? '+' : ''}
                      {s.lastBacktest.netReturnPct}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">MaxDD </span>
                    <span className="text-amber-300">{s.lastBacktest.maxDrawdownPct}%</span>
                  </div>
                </div>
              )}

              <div className="border-t border-slate-400/10 pt-3 text-xs space-y-1">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Latest Signal Evaluation</span>
                  <span className="font-mono text-[11px] tabular-nums">
                    {s.lastEvaluatedAt ? new Date(s.lastEvaluatedAt).toLocaleTimeString() : 'Pending'}
                  </span>
                </div>
                <div className="font-mono text-slate-200">
                  {s.lastSignal
                    ? `${s.lastSignal.direction} — ${s.lastSignal.reason}`
                    : 'Waiting for Capital.com candle series...'}
                </div>
                {s.orchestratorReason && (
                  <div className="text-[11px] text-slate-400">
                    Orchestrator: {s.orchestratorReason}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Signal Audit Log */}
      <section className="rounded-md border border-slate-400/15 bg-[#11192C]">
        <div className="border-b border-slate-400/15 px-4 py-3">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Actionable Signal &amp; Execution Log
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Strategy</th>
                <th className="px-4 py-2.5">Instrument</th>
                <th className="px-4 py-2.5">Signal</th>
                <th className="px-4 py-2.5 text-right">Price</th>
                <th className="px-4 py-2.5">Risk Routing</th>
                <th className="px-4 py-2.5">Trigger Condition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {snapshot.signals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No directional crossover or breakout signals triggered yet on live candles.
                  </td>
                </tr>
              ) : (
                snapshot.signals.map((sig) => (
                  <tr key={sig.id} className="hover:bg-[#162033]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">
                      {new Date(sig.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-200">{sig.strategyName}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-200">{sig.epic}</td>
                    <td
                      className={`px-4 py-2.5 font-mono font-semibold ${
                        sig.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {sig.direction}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {sig.price.toFixed(4)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {sig.routedToRisk ? `Routed (${sig.orderId ?? 'OMS'})` : 'Disarmed (Alert Only)'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{sig.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
