import React, { useEffect, useState } from 'react';
import { OctagonAlert, RefreshCw, ShieldCheck } from 'lucide-react';
import type { RiskPolicy, WorkspaceSnapshot } from '../types/trading';
import {
  runBrokerReconciliation,
  toggleKillSwitch,
  updateRiskPolicy,
} from '../lib/api';

interface RiskCenterWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  onUpdated: () => void;
}

export const RiskCenterWorkspace: React.FC<RiskCenterWorkspaceProps> = ({
  snapshot,
  onUpdated,
}) => {
  const [policy, setPolicy] = useState<RiskPolicy>(snapshot.riskPolicy);
  const [saving, setSaving] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setPolicy(snapshot.riskPolicy);
  }, [snapshot.riskPolicy]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await updateRiskPolicy(policy);
      setNotice('Central Risk Policy updated and enforced atomically.');
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleKillSwitch = async () => {
    await toggleKillSwitch(!snapshot.riskPolicy.killSwitchActive);
    onUpdated();
  };

  const handleReconcile = async () => {
    setReconciling(true);
    setNotice(null);
    try {
      const report = await runBrokerReconciliation();
      setNotice(
        report.inSync
          ? 'Broker reconciliation complete: Internal OMS matches Capital.com.'
          : `Reconciliation detected ${report.discrepancies.length} discrepancy item(s).`,
      );
      onUpdated();
    } finally {
      setReconciling(false);
    }
  };

  const recon = snapshot.reconciliation;

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Central Risk Authority &amp; Reconciliation
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Mandatory pre-trade authorization layer governing all manual and algorithmic order
            intents, exposure reservations, and Capital.com state reconciliation.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={reconciling}
            onClick={() => void handleReconcile()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-400/20 bg-[#162033] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#1E293B]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconciling ? 'animate-spin' : ''}`} />
            Run Reconciliation
          </button>

          <button
            type="button"
            onClick={() => void handleKillSwitch()}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium text-white ${
              snapshot.riskPolicy.killSwitchActive
                ? 'bg-red-600 hover:bg-red-500'
                : 'border border-red-500/40 bg-red-950/40 text-red-200 hover:bg-red-900/50'
            }`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {snapshot.riskPolicy.killSwitchActive ? 'Deactivate Kill Switch' : 'Activate Kill Switch'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-md border border-blue-500/30 bg-blue-950/25 px-4 py-2.5 text-xs text-blue-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => void handleSavePolicy(e)}
          className="lg:col-span-7 rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-400/15 pb-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Pre-Trade Risk Limits
            </h2>
            <span className="text-xs text-slate-400">Fail-Closed Enforcement</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Daily Floating Loss</label>
              <input
                type="number"
                min="1"
                step="any"
                value={policy.maxDailyLoss}
                onChange={(e) => setPolicy({ ...policy, maxDailyLoss: Number(e.target.value) })}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Gross Notional Exposure</label>
              <input
                type="number"
                min="100"
                step="any"
                value={policy.maxGrossExposure}
                onChange={(e) => setPolicy({ ...policy, maxGrossExposure: Number(e.target.value) })}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Single Order Size</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={policy.maxSingleOrderSize}
                onChange={(e) =>
                  setPolicy({ ...policy, maxSingleOrderSize: Number(e.target.value) })
                }
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Open Positions</label>
              <input
                type="number"
                min="1"
                value={policy.maxOpenPositions}
                onChange={(e) => setPolicy({ ...policy, maxOpenPositions: Number(e.target.value) })}
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Max Feed Staleness (ms)</label>
              <input
                type="number"
                min="1000"
                step="500"
                value={policy.maxFeedStalenessMs}
                onChange={(e) =>
                  setPolicy({ ...policy, maxFeedStalenessMs: Number(e.target.value) })
                }
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Strategy Cooldown (sec)</label>
              <input
                type="number"
                min="1"
                value={policy.minSecondsBetweenStrategyOrders}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    minSecondsBetweenStrategyOrders: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Max Correlated Positions (r &ge; 0.80)
              </label>
              <input
                type="number"
                min="1"
                value={policy.maxCorrelationExposure ?? 2}
                onChange={(e) =>
                  setPolicy({
                    ...policy,
                    maxCorrelationExposure: Number(e.target.value),
                  })
                }
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={policy.haltOnReconciliationMismatch}
                onChange={(e) =>
                  setPolicy({ ...policy, haltOnReconciliationMismatch: e.target.checked })
                }
              />
              Halt new orders automatically if reconciliation reports unresolved Capital.com deals
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={policy.autoLifecycleManagement ?? true}
                onChange={(e) =>
                  setPolicy({ ...policy, autoLifecycleManagement: e.target.checked })
                }
              />
              Enable autonomous Intelligent Trade Lifecycle management (ATR trailing stops &amp; thesis exits)
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {saving ? 'Updating Policy...' : 'Save Risk Policy'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 rounded-md border border-slate-400/15 bg-[#11192C] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-400/15 pb-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Broker Reconciliation Status
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                recon?.inSync ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {recon ? (recon.inSync ? 'Synchronized' : 'Attention Required') : 'Pending'}
            </span>
          </div>

          {recon ? (
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Last Verified</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {new Date(recon.checkedAt).toLocaleTimeString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Broker Open Positions</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {recon.brokerPositionCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Broker Working Orders</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {recon.brokerWorkingOrderCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Unresolved Local Deals</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {recon.unresolvedOrdersCount}
                </span>
              </div>

              {recon.discrepancies.length > 0 && (
                <div className="mt-3 rounded border border-amber-500/30 bg-amber-950/25 p-3 text-amber-200">
                  {recon.discrepancies.map((d, i) => (
                    <div key={i}>{d}</div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Reconciliation report pending.</p>
          )}
        </div>
      </div>

      {/* Risk Decision Audit Ledger */}
      <section className="rounded-md border border-slate-400/15 bg-[#11192C]">
        <div className="border-b border-slate-400/15 px-4 py-3">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Pre-Trade Risk Decision Audit
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Instrument</th>
                <th className="px-4 py-2.5">Side / Size</th>
                <th className="px-4 py-2.5 text-right">Est. Notional</th>
                <th className="px-4 py-2.5">Decision</th>
                <th className="px-4 py-2.5">Audit Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {snapshot.riskAudits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No order intents evaluated yet.
                  </td>
                </tr>
              ) : (
                snapshot.riskAudits.map((r) => (
                  <tr key={r.id} className="hover:bg-[#162033]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{r.source}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-100">{r.epic}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-200">
                      {r.direction} {r.size}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                      {r.estimatedExposure.toFixed(2)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono font-semibold ${
                        r.approved ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {r.approved ? 'APPROVED' : 'REJECTED'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">{r.reasons.join('; ')}</td>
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
