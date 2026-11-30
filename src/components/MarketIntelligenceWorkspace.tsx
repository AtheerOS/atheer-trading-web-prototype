import React, { useState } from 'react';
import { Activity, AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import type { ChartResolution, WorkspaceSnapshot } from '../types/trading';
import { fetchMarketIntelligence, requestAiAdvisory } from '../lib/api';

interface MarketIntelligenceWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  activeEpic: string | null;
  activeResolution: ChartResolution;
  onRefreshSnapshot: () => void;
  onOpenInTerminal: (epic: string) => void;
}

export const MarketIntelligenceWorkspace: React.FC<MarketIntelligenceWorkspaceProps> = ({
  snapshot,
  activeEpic,
  activeResolution,
  onRefreshSnapshot,
  onOpenInTerminal,
}) => {
  const reports = Object.values(snapshot.marketIntelligence ?? {});
  const [selectedEpic, setSelectedEpic] = useState<string>(
    activeEpic ?? reports[0]?.epic ?? Object.keys(snapshot.instruments)[0] ?? '',
  );
  const [refreshing, setRefreshing] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const activeReport =
    (selectedEpic ? snapshot.marketIntelligence?.[selectedEpic] : undefined) ??
    reports[0] ??
    null;

  const handleRefreshIntel = async () => {
    if (!selectedEpic) return;
    setRefreshing(true);
    try {
      await fetchMarketIntelligence(selectedEpic, activeResolution);
      onRefreshSnapshot();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRunAiAdvisory = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      await requestAiAdvisory();
      onRefreshSnapshot();
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate AI advisory intelligence',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const ai = snapshot.aiAdvisory;
  const availableEpics = Array.from(
    new Set([...reports.map((r) => r.epic), ...snapshot.streamBudget.subscribedEpics]),
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Market Intelligence &amp; Regime Detection
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Continuous multi-timeframe regime classification, volatility clustering, market
            structure, cross-asset correlation, and server-side advisory AI evaluation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {availableEpics.length > 0 && (
            <select
              aria-label="Inspect market intelligence instrument"
              value={selectedEpic}
              onChange={(e) => setSelectedEpic(e.target.value)}
              className="rounded-md border border-slate-400/20 bg-[#11192C] px-3 py-2 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {availableEpics.map((ep) => (
                <option key={ep} value={ep}>
                  {ep}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={refreshing || !selectedEpic}
            onClick={() => void handleRefreshIntel()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-400/20 bg-[#162033] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E293B] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Analyze Instrument
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void handleRunAiAdvisory()}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'Analyzing with Gemini...' : 'Run AI Advisory'}
          </button>
        </div>
      </div>

      {/* Top Regime KPI Strip */}
      {activeReport ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="text-[11px] text-slate-400">Market Regime ({activeReport.epic})</div>
            <div className="mt-1.5 font-mono text-base font-semibold text-blue-300">
              {activeReport.regime}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              Confidence {activeReport.confidence}%
            </div>
          </div>

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="text-[11px] text-slate-400">Directional Bias &amp; Strength</div>
            <div
              className={`mt-1.5 font-mono text-base font-semibold ${
                activeReport.trendDirection === 'BULLISH'
                  ? 'text-emerald-400'
                  : activeReport.trendDirection === 'BEARISH'
                    ? 'text-red-400'
                    : 'text-slate-300'
              }`}
            >
              {activeReport.trendDirection}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              Strength {activeReport.trendStrength}/100 · {activeReport.structureBias}
            </div>
          </div>

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="text-[11px] text-slate-400">Volatility &amp; ATR %</div>
            <div className="mt-1.5 font-mono text-base font-semibold text-slate-100">
              {activeReport.volatilityState}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              ATR {activeReport.atrPct.toFixed(3)}% · Z={activeReport.zScore.toFixed(2)}
            </div>
          </div>

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="text-[11px] text-slate-400">Momentum &amp; RSI</div>
            <div className="mt-1.5 font-mono text-base font-semibold text-slate-100 tabular-nums">
              {activeReport.momentumScore >= 0 ? `+${activeReport.momentumScore}` : activeReport.momentumScore}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              RSI {activeReport.indicators.rsi?.toFixed(1) ?? '—'} · ADX{' '}
              {activeReport.indicators.adx?.toFixed(1) ?? '—'}
            </div>
          </div>

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="text-[11px] text-slate-400">Session &amp; Liquidity Spread</div>
            <div
              className={`mt-1.5 font-mono text-base font-semibold ${
                activeReport.tradeableNow ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {activeReport.marketStatus}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              Spread {activeReport.liquiditySpreadPct.toFixed(3)}%
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-6 text-xs text-slate-400">
          Select an instrument and click &ldquo;Analyze Instrument&rdquo; to inspect quantitative
          regime telemetry.
        </div>
      )}

      {activeReport && activeReport.anomalies.length > 0 && (
        <div className="rounded-md border border-amber-500/35 bg-amber-950/25 p-4 text-xs text-amber-200 space-y-1">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Active Market Anomalies ({activeReport.epic})
          </div>
          {activeReport.anomalies.map((a, idx) => (
            <div key={idx} className="font-mono text-[11px]">
              · {a}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Multi-Timeframe & Key Structural Levels */}
        <section className="lg:col-span-6 rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-400/15 pb-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Multi-Timeframe &amp; Structure Levels
            </h2>
            {activeReport && (
              <button
                type="button"
                onClick={() => onOpenInTerminal(activeReport.epic)}
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                Open {activeReport.epic} Terminal
              </button>
            )}
          </div>

          {activeReport ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded border border-slate-400/15 bg-[#0B1120] p-3">
                  <div className="text-[11px] text-slate-400">Resistance Levels</div>
                  <div className="mt-1.5 space-y-1 font-mono tabular-nums text-red-300">
                    {activeReport.resistanceLevels.length > 0
                      ? activeReport.resistanceLevels.map((lvl, i) => <div key={i}>{lvl}</div>)
                      : '—'}
                  </div>
                </div>
                <div className="rounded border border-slate-400/15 bg-[#0B1120] p-3">
                  <div className="text-[11px] text-slate-400">Support Levels</div>
                  <div className="mt-1.5 space-y-1 font-mono tabular-nums text-emerald-300">
                    {activeReport.supportLevels.length > 0
                      ? activeReport.supportLevels.map((lvl, i) => <div key={i}>{lvl}</div>)
                      : '—'}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[11px] font-medium text-slate-400">
                  Timeframe Alignment
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-400/15 text-[11px] text-slate-400">
                    <tr>
                      <th className="py-2">Resolution</th>
                      <th className="py-2">Trend</th>
                      <th className="py-2">Regime</th>
                      <th className="py-2 text-right">RSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-400/10">
                    {activeReport.multiTimeframe.map((tf) => (
                      <tr key={tf.resolution}>
                        <td className="py-2 font-mono text-slate-200">{tf.resolution}</td>
                        <td
                          className={`py-2 font-mono font-medium ${
                            tf.trend === 'BULLISH'
                              ? 'text-emerald-400'
                              : tf.trend === 'BEARISH'
                                ? 'text-red-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {tf.trend}
                        </td>
                        <td className="py-2 font-mono text-slate-300">{tf.regime}</td>
                        <td className="py-2 text-right font-mono tabular-nums text-slate-200">
                          {tf.rsi ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-slate-400/15 pt-3 font-mono text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-500">Supertrend: </span>
                  <span className="text-slate-200">
                    {activeReport.indicators.supertrendDirection ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Stoch %K: </span>
                  <span className="text-slate-200">
                    {activeReport.indicators.stochasticK?.toFixed(1) ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">CCI: </span>
                  <span className="text-slate-200">
                    {activeReport.indicators.cci?.toFixed(1) ?? '—'}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No regime snapshot available yet.</p>
          )}
        </section>

        {/* Cross-Asset Correlation Matrix */}
        <section className="lg:col-span-6 rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-400/15 pb-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Cross-Asset Correlation Matrix
            </h2>
            <span className="text-xs text-slate-400">Used by Orchestrator Correlation Cap</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-400/15 text-[11px] text-slate-400">
                <tr>
                  <th className="py-2">Instrument A</th>
                  <th className="py-2">Instrument B</th>
                  <th className="py-2 text-right">Pearson r</th>
                  <th className="py-2 text-right">Co-Movement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400/10">
                {(snapshot.correlations ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      Load at least two active instruments with OHLC history to compute return
                      correlations.
                    </td>
                  </tr>
                ) : (
                  snapshot.correlations!.map((c) => (
                    <tr key={`${c.epicA}-${c.epicB}`}>
                      <td className="py-2 font-mono text-slate-100">{c.epicA}</td>
                      <td className="py-2 font-mono text-slate-100">{c.epicB}</td>
                      <td
                        className={`py-2 text-right font-mono tabular-nums font-medium ${
                          Math.abs(c.correlation) >= 0.8
                            ? 'text-amber-300'
                            : c.correlation >= 0
                              ? 'text-emerald-400'
                              : 'text-blue-400'
                        }`}
                      >
                        {c.correlation.toFixed(3)}
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        {Math.abs(c.correlation) >= 0.8
                          ? 'High Overlap'
                          : Math.abs(c.correlation) >= 0.45
                            ? 'Moderate'
                            : 'Uncorrelated'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Advisory AI Intelligence Layer */}
      <section className="rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/15 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-400" />
            <h2 className="font-display text-sm font-semibold text-slate-100">
              AI Advisory Intelligence Layer (Server-Side)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {ai ? `${ai.model} · ${new Date(ai.generatedAt).toLocaleTimeString()}` : 'On-demand analysis'}
          </span>
        </div>

        {aiError && (
          <div className="rounded border border-red-500/35 bg-red-950/30 px-4 py-3 text-xs text-red-200">
            {aiError}
          </div>
        )}

        {ai ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded border border-slate-400/15 bg-[#0B1120] p-4 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Market Summary</div>
                <p className="leading-relaxed text-slate-200">{ai.marketSummary}</p>
              </div>
              <div className="rounded border border-slate-400/15 bg-[#0B1120] p-4 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Regime Validation</div>
                <p className="leading-relaxed text-slate-200">{ai.regimeValidation}</p>
              </div>
            </div>

            {ai.topStrategyRecommendations.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-medium text-slate-400">
                  Strategy Portfolio Guidance
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {ai.topStrategyRecommendations.map((rec, i) => (
                    <div
                      key={`${rec.strategyId}-${i}`}
                      className="rounded border border-slate-400/15 bg-[#0B1120] p-3"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-slate-200">{rec.strategyId}</span>
                        <span
                          className={`font-semibold ${
                            rec.verdict === 'BOOST'
                              ? 'text-emerald-400'
                              : rec.verdict === 'PAUSE'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {rec.verdict}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-400">{rec.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ai.openPositionGuidance.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-medium text-slate-400">
                  Open Position Lifecycle Advisory
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {ai.openPositionGuidance.map((pos, i) => (
                    <div
                      key={`${pos.dealId}-${i}`}
                      className="rounded border border-slate-400/15 bg-[#0B1120] p-3"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-slate-200">
                          {pos.epic} ({pos.dealId})
                        </span>
                        <span className="text-blue-300 font-semibold">{pos.posture}</span>
                      </div>
                      <p className="mt-1 text-slate-400">{pos.rationale}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[11px] text-slate-500">{ai.advisoryDisclaimer}</div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Click &ldquo;Run AI Advisory&rdquo; to evaluate current Capital.com market regimes,
            active strategy alignment, and open exposure using Gemini. Advisory insights never
            bypass the Central Risk Engine.
          </p>
        )}
      </section>
    </div>
  );
};
