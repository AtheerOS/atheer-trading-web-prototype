import React, { useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import type { ActivityItem, TransactionItem, WorkspaceSnapshot } from '../types/trading';
import {
  cancelWorkingOrder,
  closePosition,
  evaluatePositionsLifecycle,
  fetchActivityHistory,
  fetchTransactionHistory,
  modifyPosition,
  updatePositionLifecycleConfig,
} from '../lib/api';

interface OrdersPositionsWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  onRefreshSnapshot: () => void;
}

export const OrdersPositionsWorkspace: React.FC<OrdersPositionsWorkspaceProps> = ({
  snapshot,
  onRefreshSnapshot,
}) => {
  const [subTab, setSubTab] = useState<
    'positions' | 'lifecycle' | 'working' | 'activity' | 'transactions'
  >('positions');
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [editingDealId, setEditingDealId] = useState<string | null>(null);
  const [editStop, setEditStop] = useState('');
  const [editProfit, setEditProfit] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadBrokerHistory = async (target: 'activity' | 'transactions') => {
    setLoadingHistory(true);
    setError(null);
    try {
      if (target === 'activity') {
        setActivities(await fetchActivityHistory());
      } else {
        setTransactions(await fetchTransactionHistory());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Capital.com history');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSavePositionSlTp = async (dealId: string) => {
    setError(null);
    try {
      await modifyPosition(dealId, {
        stopLevel: editStop === '' ? null : Number(editStop),
        profitLevel: editProfit === '' ? null : Number(editProfit),
      });
      setEditingDealId(null);
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to modify position');
    }
  };

  const handleClose = async (dealId: string) => {
    setError(null);
    try {
      await closePosition(dealId);
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close position');
    }
  };

  const handleCancelWorking = async (dealId: string) => {
    setError(null);
    try {
      await cancelWorkingOrder(dealId);
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel working order');
    }
  };

  const handleToggleAutoManage = async (dealId: string, current: boolean) => {
    setError(null);
    try {
      await updatePositionLifecycleConfig(dealId, { autoManaged: !current });
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update lifecycle setting');
    }
  };

  const handleEvaluateLifecycle = async () => {
    setLoadingHistory(true);
    setError(null);
    try {
      await evaluatePositionsLifecycle();
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lifecycle evaluation failed');
    } finally {
      setLoadingHistory(false);
    }
  };

  const lifecycleEvents = snapshot.lifecycleEvents ?? [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Positions, Trade Lifecycle &amp; Broker History
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Manage open Capital.com positions, autonomous trailing protection &amp; thesis checks,
            and audit account activity and transactions.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={loadingHistory}
            onClick={() => void handleEvaluateLifecycle()}
            className="inline-flex items-center gap-2 rounded-md border border-blue-500/35 bg-blue-950/30 px-3.5 py-2 text-xs font-medium text-blue-200 hover:bg-blue-900/40"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Evaluate Lifecycle
          </button>

          <button
            type="button"
            onClick={() => {
              if (subTab === 'activity' || subTab === 'transactions') {
                void loadBrokerHistory(subTab);
              } else {
                onRefreshSnapshot();
              }
            }}
            className="inline-flex items-center gap-2 rounded-md border border-slate-400/20 bg-[#162033] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E293B]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
            Sync from Capital.com
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'positions', label: `Open Positions (${snapshot.positions.length})` },
            { id: 'lifecycle', label: `Lifecycle Timeline (${lifecycleEvents.length})` },
            { id: 'working', label: `Working Orders (${snapshot.workingOrders.length})` },
            { id: 'activity', label: 'Capital.com Activity History' },
            { id: 'transactions', label: 'Transaction Ledger' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              if (tab.id === 'activity' || tab.id === 'transactions') {
                void loadBrokerHistory(tab.id);
              }
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'border border-slate-400/15 bg-[#11192C] text-slate-300 hover:bg-[#162033]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-slate-400/15 bg-[#11192C]">
        {subTab === 'positions' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Deal ID</th>
                <th className="px-4 py-3">Instrument</th>
                <th className="px-4 py-3">Side</th>
                <th className="px-4 py-3 text-right">Size</th>
                <th className="px-4 py-3 text-right">Entry</th>
                <th className="px-4 py-3 text-right">Stop Loss</th>
                <th className="px-4 py-3 text-right">Take Profit</th>
                <th className="px-4 py-3">Lifecycle Health</th>
                <th className="px-4 py-3 text-right">P&amp;L</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {snapshot.positions.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                    No open positions reported by Capital.com.
                  </td>
                </tr>
              ) : (
                snapshot.positions.map((pos) => {
                  const isEditing = editingDealId === pos.dealId;
                  const lc = snapshot.lifecycleStates?.[pos.dealId];
                  const autoManaged =
                    lc?.autoManaged ?? Boolean(snapshot.riskPolicy.autoLifecycleManagement ?? true);
                  return (
                    <tr key={pos.dealId} className="hover:bg-[#162033]">
                      <td className="px-4 py-3 font-mono text-slate-400">{pos.dealId}</td>
                      <td className="px-4 py-3 font-medium text-slate-100">{pos.epic}</td>
                      <td
                        className={`px-4 py-3 font-mono font-semibold ${
                          pos.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {pos.direction}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                        {pos.size}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-300">
                        {pos.level}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editStop}
                            onChange={(e) => setEditStop(e.target.value)}
                            className="w-24 rounded border border-slate-400/25 bg-[#0B1120] px-2 py-1 text-right text-xs text-slate-100"
                          />
                        ) : (
                          <span className="text-slate-300">{pos.stopLevel ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            value={editProfit}
                            onChange={(e) => setEditProfit(e.target.value)}
                            className="w-24 rounded border border-slate-400/25 bg-[#0B1120] px-2 py-1 text-right text-xs text-slate-100"
                          />
                        ) : (
                          <span className="text-slate-300">{pos.profitLevel ?? '—'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              lc?.thesisStatus === 'INVALIDATED'
                                ? 'text-red-400'
                                : lc?.thesisStatus === 'WEAKENING'
                                  ? 'text-amber-300'
                                  : 'text-emerald-400'
                            }
                          >
                            {lc ? `${lc.stage} · ${lc.healthScore}/100` : 'MONITORING'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleToggleAutoManage(pos.dealId, autoManaged)}
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${
                              autoManaged
                                ? 'border-blue-500/40 text-blue-300'
                                : 'border-slate-500/30 text-slate-500'
                            }`}
                          >
                            {autoManaged ? 'AUTO' : 'MANUAL'}
                          </button>
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums ${
                          (pos.upl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {pos.upl !== undefined ? `${pos.upl >= 0 ? '+' : ''}${pos.upl.toFixed(2)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleSavePositionSlTp(pos.dealId)}
                                className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDealId(null)}
                                className="rounded border border-slate-400/20 px-2.5 py-1 text-[11px] text-slate-300"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDealId(pos.dealId);
                                  setEditStop(pos.stopLevel !== undefined ? String(pos.stopLevel) : '');
                                  setEditProfit(
                                    pos.profitLevel !== undefined ? String(pos.profitLevel) : '',
                                  );
                                }}
                                className="rounded border border-slate-400/20 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-[#1E293B]"
                              >
                                Edit SL/TP
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleClose(pos.dealId)}
                                className="rounded border border-red-500/35 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                              >
                                Close
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {subTab === 'lifecycle' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Deal ID</th>
                <th className="px-4 py-3">Epic</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Stop Change</th>
                <th className="px-4 py-3">Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {lifecycleEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No autonomous trade lifecycle modifications recorded yet.
                  </td>
                </tr>
              ) : (
                lifecycleEvents.map((ev) => (
                  <tr key={ev.eventId} className="hover:bg-[#162033]">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{ev.dealId}</td>
                    <td className="px-4 py-3 font-medium text-slate-100">{ev.epic}</td>
                    <td className="px-4 py-3 font-mono text-blue-300">{ev.stage}</td>
                    <td className="px-4 py-3 font-mono text-emerald-400">{ev.action}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-300">
                      {ev.previousStopLevel ?? '—'} → {ev.newStopLevel ?? 'Closed'}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{ev.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {subTab === 'working' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Deal ID</th>
                <th className="px-4 py-3">Epic</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Side</th>
                <th className="px-4 py-3 text-right">Size</th>
                <th className="px-4 py-3 text-right">Trigger Level</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {snapshot.workingOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No active working orders on Capital.com.
                  </td>
                </tr>
              ) : (
                snapshot.workingOrders.map((wo) => (
                  <tr key={wo.dealId} className="hover:bg-[#162033]">
                    <td className="px-4 py-3 font-mono text-slate-400">{wo.dealId}</td>
                    <td className="px-4 py-3 font-medium text-slate-100">{wo.epic}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">{wo.type}</td>
                    <td
                      className={`px-4 py-3 font-mono font-semibold ${
                        wo.direction === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {wo.direction}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                      {wo.orderSize}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                      {wo.orderLevel}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleCancelWorking(wo.dealId)}
                        className="rounded border border-red-500/35 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-950/40"
                      >
                        Cancel Order
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {subTab === 'activity' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Timestamp (UTC)</th>
                <th className="px-4 py-3">Epic</th>
                <th className="px-4 py-3">Activity Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Deal ID</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {loadingHistory ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Fetching Capital.com activity log...
                  </td>
                </tr>
              ) : activities.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No activity records returned for the default lookback window.
                  </td>
                </tr>
              ) : (
                activities.map((act, idx) => (
                  <tr key={`${act.dealId}-${idx}`} className="hover:bg-[#162033]">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                      {act.dateUTC}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-100">{act.epic}</td>
                    <td className="px-4 py-3 text-slate-300">{act.type}</td>
                    <td className="px-4 py-3 font-mono text-slate-200">{act.status}</td>
                    <td className="px-4 py-3 font-mono text-slate-400">{act.dealId}</td>
                    <td className="px-4 py-3 text-slate-300">{act.description ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {subTab === 'transactions' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-3">Timestamp (UTC)</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Instrument</th>
                <th className="px-4 py-3 text-right">Amount / Size</th>
                <th className="px-4 py-3">Currency</th>
                <th className="px-4 py-3">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {loadingHistory ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Fetching Capital.com financial transactions...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No financial transactions returned.
                  </td>
                </tr>
              ) : (
                transactions.map((tx, idx) => (
                  <tr key={`${tx.reference ?? idx}`} className="hover:bg-[#162033]">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-400">
                      {tx.dateUTC}
                    </td>
                    <td className="px-4 py-3 text-slate-200">{tx.transactionType}</td>
                    <td className="px-4 py-3 text-slate-300">{tx.instrumentName ?? '—'}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                      {tx.size ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{tx.currency}</td>
                    <td className="px-4 py-3 font-mono text-slate-400">{tx.reference ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
