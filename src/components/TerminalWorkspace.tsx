import React, { useMemo, useState } from 'react';
import { Pin, PinOff, Search, Trash2 } from 'lucide-react';
import type {
  ChartResolution,
  ClientSentiment,
  MarketInstrument,
  OhlcCandle,
  OrderLedgerRecord,
  WorkspaceSnapshot,
} from '../types/trading';
import {
  cancelWorkingOrder,
  closePosition,
  searchMarkets,
  setStreamPinned,
} from '../lib/api';
import { LiveChart } from './LiveChart';
import { OrderTicket } from './OrderTicket';

interface TerminalWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  activeEpic: string | null;
  activeResolution: ChartResolution;
  candles: OhlcCandle[];
  sentiment: ClientSentiment | null;
  chartLoading: boolean;
  onSelectInstrument: (epic: string, resolution?: ChartResolution) => void;
  onOrderSubmitted: (record: OrderLedgerRecord) => void;
  onRefreshSnapshot: () => void;
}

export const TerminalWorkspace: React.FC<TerminalWorkspaceProps> = ({
  snapshot,
  activeEpic,
  activeResolution,
  candles,
  sentiment,
  chartLoading,
  onSelectInstrument,
  onOrderSubmitted,
  onRefreshSnapshot,
}) => {
  const [filterText, setFilterText] = useState('');
  const [remoteSearchResults, setRemoteSearchResults] = useState<MarketInstrument[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [blotterTab, setBlotterTab] = useState<'positions' | 'working' | 'ledger'>('positions');
  const [busyDealId, setBusyDealId] = useState<string | null>(null);
  const [blotterError, setBlotterError] = useState<string | null>(null);

  const activeInstrument = activeEpic ? snapshot.instruments[activeEpic] ?? null : null;
  const activeQuote = activeEpic ? snapshot.quotes[activeEpic] ?? null : null;

  const watchlistEpics = useMemo(() => {
    const pinned = snapshot.streamBudget.pinnedEpics;
    const subscribed = snapshot.streamBudget.subscribedEpics;
    return Array.from(new Set([...pinned, ...subscribed]));
  }, [snapshot.streamBudget]);

  const displayedInstruments = useMemo(() => {
    if (remoteSearchResults) return remoteSearchResults;
    const list = watchlistEpics
      .map((epic) => snapshot.instruments[epic])
      .filter((inst): inst is MarketInstrument => Boolean(inst));

    if (!filterText.trim()) return list;
    const q = filterText.trim().toLowerCase();
    return list.filter(
      (m) =>
        m.epic.toLowerCase().includes(q) ||
        m.instrumentName.toLowerCase().includes(q) ||
        m.instrumentType.toLowerCase().includes(q),
    );
  }, [remoteSearchResults, watchlistEpics, snapshot.instruments, filterText]);

  const handleRemoteSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filterText.trim()) {
      setRemoteSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const results = await searchMarkets(filterText.trim());
      setRemoteSearchResults(results);
    } finally {
      setSearching(false);
    }
  };

  const handleTogglePin = async (epic: string, currentlyPinned: boolean) => {
    setBlotterError(null);
    try {
      await setStreamPinned(epic, !currentlyPinned);
      onRefreshSnapshot();
    } catch (err) {
      setBlotterError(err instanceof Error ? err.message : 'Unable to update stream subscription');
    }
  };

  const handleClosePosition = async (dealId: string) => {
    setBusyDealId(dealId);
    setBlotterError(null);
    try {
      await closePosition(dealId);
      onRefreshSnapshot();
    } catch (err) {
      setBlotterError(err instanceof Error ? err.message : 'Failed to close position');
    } finally {
      setBusyDealId(null);
    }
  };

  const handleCancelOrder = async (dealId: string) => {
    setBusyDealId(dealId);
    setBlotterError(null);
    try {
      await cancelWorkingOrder(dealId);
      onRefreshSnapshot();
    } catch (err) {
      setBlotterError(err instanceof Error ? err.message : 'Failed to cancel working order');
    } finally {
      setBusyDealId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Main 3-column execution desk */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Watchlist & Live Quotes */}
        <section className="xl:col-span-3 flex flex-col rounded-md border border-slate-400/15 bg-[#11192C]">
          <div className="border-b border-slate-400/15 p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-slate-200">
                Live Watchlist
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {snapshot.streamBudget.subscribedEpics.length} / {snapshot.streamBudget.maxStreams} streams
              </span>
            </div>

            <form onSubmit={(e) => void handleRemoteSearch(e)} className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    if (!e.target.value.trim()) setRemoteSearchResults(null);
                  }}
                  placeholder="Filter or search Capital.com..."
                  className="w-full rounded border border-slate-400/20 bg-[#0B1120] py-1.5 pl-8 pr-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="rounded border border-slate-400/20 bg-[#162033] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#1E293B] whitespace-nowrap"
              >
                {searching ? '...' : 'Find'}
              </button>
            </form>
          </div>

          <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-400/10">
            {displayedInstruments.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                No matching instruments found.
              </div>
            ) : (
              displayedInstruments.map((inst) => {
                const quote = snapshot.quotes[inst.epic];
                const bid = quote?.bid ?? inst.bid;
                const offer = quote?.offer ?? inst.offer;
                const isSelected = inst.epic === activeEpic;
                const isPinned = snapshot.streamBudget.pinnedEpics.includes(inst.epic);

                return (
                  <div
                    key={inst.epic}
                    onClick={() => {
                      setRemoteSearchResults(null);
                      onSelectInstrument(inst.epic);
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                      isSelected ? 'bg-[#1E293B]' : 'hover:bg-[#162033]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {inst.epic}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {inst.instrumentName} · {inst.instrumentType}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right font-mono text-xs tabular-nums">
                        <div className="text-slate-100">{bid ?? '—'}</div>
                        <div className="text-[11px] text-slate-400">{offer ?? '—'}</div>
                      </div>
                      <button
                        type="button"
                        aria-label={isPinned ? 'Unpin stream' : 'Pin stream'}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTogglePin(inst.epic, isPinned);
                        }}
                        className="p-1 text-slate-500 hover:text-slate-200"
                      >
                        {isPinned ? <Pin className="h-3.5 w-3.5 text-blue-400" /> : <PinOff className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Live Candlestick Chart */}
        <section className="xl:col-span-6 min-h-[460px]">
          <LiveChart
            epic={activeEpic}
            instrument={activeInstrument}
            quote={activeQuote}
            resolution={activeResolution}
            candles={candles}
            loading={chartLoading}
            onChangeResolution={(res) => {
              if (activeEpic) onSelectInstrument(activeEpic, res);
            }}
          />
        </section>

        {/* Order Ticket & Client Sentiment */}
        <section className="xl:col-span-3 flex flex-col gap-4">
          <OrderTicket
            epic={activeEpic}
            instrument={activeInstrument}
            quote={activeQuote}
            riskPolicy={snapshot.riskPolicy}
            health={snapshot.health}
            onOrderSubmitted={onOrderSubmitted}
          />

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-xs font-semibold text-slate-200">
                Capital.com Client Sentiment
              </h3>
              <span className="font-mono text-[11px] text-slate-400">{activeEpic ?? '—'}</span>
            </div>
            {sentiment ? (
              <div>
                <div className="mb-1.5 flex justify-between font-mono text-xs tabular-nums">
                  <span className="text-emerald-400">
                    Long {sentiment.longPositionPercentage.toFixed(0)}%
                  </span>
                  <span className="text-red-400">
                    Short {sentiment.shortPositionPercentage.toFixed(0)}%
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded bg-[#0B1120]">
                  <div
                    style={{ width: `${sentiment.longPositionPercentage}%` }}
                    className="bg-emerald-500"
                  />
                  <div
                    style={{ width: `${sentiment.shortPositionPercentage}%` }}
                    className="bg-red-500"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Sentiment data unavailable for this instrument.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Blotter */}
      <section className="rounded-md border border-slate-400/15 bg-[#11192C]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-400/15 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBlotterTab('positions')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                blotterTab === 'positions'
                  ? 'bg-[#1E293B] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Open Positions ({snapshot.positions.length})
            </button>
            <button
              type="button"
              onClick={() => setBlotterTab('working')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                blotterTab === 'working'
                  ? 'bg-[#1E293B] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Working Orders ({snapshot.workingOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setBlotterTab('ledger')}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                blotterTab === 'ledger'
                  ? 'bg-[#1E293B] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Order Ledger &amp; Confirmations ({snapshot.orderLedger.length})
            </button>
          </div>
          {blotterError && <span className="text-xs text-red-400">{blotterError}</span>}
        </div>

        <div className="overflow-x-auto">
          {blotterTab === 'positions' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Instrument</th>
                  <th className="px-4 py-2.5">Direction</th>
                  <th className="px-4 py-2.5 text-right">Size</th>
                  <th className="px-4 py-2.5 text-right">Entry</th>
                  <th className="px-4 py-2.5 text-right">Current</th>
                  <th className="px-4 py-2.5 text-right">Stop / Target</th>
                  <th className="px-4 py-2.5 text-right">Floating P&amp;L</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400/10">
                {snapshot.positions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                      No open Capital.com positions on this account.
                    </td>
                  </tr>
                ) : (
                  snapshot.positions.map((pos) => {
                    const liveQ = snapshot.quotes[pos.epic];
                    const current = pos.direction === 'BUY' ? liveQ?.bid ?? pos.bid : liveQ?.offer ?? pos.offer;
                    return (
                      <tr key={pos.dealId} className="hover:bg-[#162033]">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-100">{pos.epic}</div>
                          <div className="text-[11px] text-slate-400">{pos.instrumentName}</div>
                        </td>
                        <td
                          className={`px-4 py-2.5 font-mono font-medium ${
                            pos.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {pos.direction}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                          {pos.size}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                          {pos.level}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                          {current ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                          {pos.stopLevel ?? '—'} / {pos.profitLevel ?? '—'}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                            (pos.upl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {pos.upl !== undefined ? `${pos.upl >= 0 ? '+' : ''}${pos.upl.toFixed(2)} ${pos.currency}` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={busyDealId === pos.dealId}
                            onClick={() => void handleClosePosition(pos.dealId)}
                            className="rounded border border-red-500/35 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                          >
                            {busyDealId === pos.dealId ? 'Closing...' : 'Close'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {blotterTab === 'working' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Instrument</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Direction</th>
                  <th className="px-4 py-2.5 text-right">Size</th>
                  <th className="px-4 py-2.5 text-right">Trigger Level</th>
                  <th className="px-4 py-2.5 text-right">Stop / Target</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400/10">
                {snapshot.workingOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No pending Limit or Stop working orders on Capital.com.
                    </td>
                  </tr>
                ) : (
                  snapshot.workingOrders.map((wo) => (
                    <tr key={wo.dealId} className="hover:bg-[#162033]">
                      <td className="px-4 py-2.5 font-medium text-slate-100">{wo.epic}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">{wo.type}</td>
                      <td
                        className={`px-4 py-2.5 font-mono font-medium ${
                          wo.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {wo.direction}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {wo.orderSize}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {wo.orderLevel}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-400">
                        {wo.stopLevel ?? '—'} / {wo.profitLevel ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busyDealId === wo.dealId}
                          onClick={() => void handleCancelOrder(wo.dealId)}
                          className="inline-flex items-center gap-1 rounded border border-slate-400/20 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-[#1E293B] disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {blotterTab === 'ledger' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Source</th>
                  <th className="px-4 py-2.5">Instrument</th>
                  <th className="px-4 py-2.5">Order</th>
                  <th className="px-4 py-2.5">OMS State</th>
                  <th className="px-4 py-2.5">Deal Reference / ID</th>
                  <th className="px-4 py-2.5">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400/10">
                {snapshot.orderLedger.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No orders routed through the OMS during this session yet.
                    </td>
                  </tr>
                ) : (
                  snapshot.orderLedger.map((ord) => (
                    <tr key={ord.internalOrderId} className="hover:bg-[#162033]">
                      <td className="px-4 py-2.5 font-mono text-slate-400 tabular-nums">
                        {new Date(ord.createdAt).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {ord.source === 'STRATEGY' ? ord.strategyName ?? 'Strategy' : 'Manual'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-100">{ord.epic}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-slate-200">
                        {ord.action && ord.action !== 'OPEN' ? `${ord.action} ` : ''}
                        {ord.direction} {ord.size} ({ord.orderKind})
                      </td>
                      <td
                        className={`px-4 py-2.5 font-mono font-medium ${
                          ord.state === 'CONFIRMED'
                            ? 'text-emerald-400'
                            : ord.state === 'REJECTED' || ord.state === 'BROKER_REJECTED'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {ord.state}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-400">
                        {ord.dealId ?? ord.dealReference ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{ord.reason ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
