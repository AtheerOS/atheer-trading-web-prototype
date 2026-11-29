import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, Pin, Search } from 'lucide-react';
import type { MarketInstrument, MarketNode, WorkspaceSnapshot } from '../types/trading';
import {
  fetchMarketDetails,
  fetchMarketNavigation,
  searchMarkets,
  setStreamPinned,
} from '../lib/api';

interface MarketsWorkspaceProps {
  snapshot: WorkspaceSnapshot;
  onOpenInTerminal: (epic: string) => void;
  onRefreshSnapshot: () => void;
}

export const MarketsWorkspace: React.FC<MarketsWorkspaceProps> = ({
  snapshot,
  onOpenInTerminal,
  onRefreshSnapshot,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id?: string; name: string }>>([
    { name: 'All Capital.com Categories' },
  ]);
  const [nodes, setNodes] = useState<MarketNode[]>([]);
  const [markets, setMarkets] = useState<MarketInstrument[]>([]);
  const [selectedDetails, setSelectedDetails] = useState<MarketInstrument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNode = async (nodeId?: string, trail?: Array<{ id?: string; name: string }>) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMarketNavigation(nodeId);
      setNodes(res.nodes);
      setMarkets(res.markets);
      if (trail) setBreadcrumbs(trail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Capital.com market categories');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNode(undefined, [{ name: 'All Capital.com Categories' }]);
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) {
      void loadNode(undefined, [{ name: 'All Capital.com Categories' }]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await searchMarkets(searchTerm.trim());
      setNodes([]);
      setMarkets(list);
      setBreadcrumbs([{ name: `Search: "${searchTerm.trim()}"` }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Market search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleInspect = async (epic: string) => {
    setError(null);
    try {
      const details = await fetchMarketDetails(epic);
      setSelectedDetails(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load instrument details');
    }
  };

  const handlePin = async (epic: string, isPinned: boolean) => {
    setError(null);
    try {
      await setStreamPinned(epic, !isPinned);
      onRefreshSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change stream subscription');
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-100">
            Capital.com Instrument Explorer
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Browse live CFDs, currencies, commodities, indices, shares, and crypto directly from
            Capital.com and inspect dealing constraints.
          </p>
        </div>

        <form onSubmit={(e) => void handleSearch(e)} className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search epic or asset name..."
              className="w-64 rounded-md border border-slate-400/20 bg-[#0B1120] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
          >
            Search
          </button>
        </form>
      </div>

      {/* Breadcrumbs */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
        {breadcrumbs.map((crumb, idx) => (
          <React.Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-600" />}
            <button
              type="button"
              onClick={() => void loadNode(crumb.id, breadcrumbs.slice(0, idx + 1))}
              className={`hover:text-slate-100 ${
                idx === breadcrumbs.length - 1 ? 'font-medium text-slate-200' : ''
              }`}
            >
              {crumb.name}
            </button>
          </React.Fragment>
        ))}
      </div>

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          {nodes.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {nodes.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() =>
                    void loadNode(node.id, [...breadcrumbs, { id: node.id, name: node.name }])
                  }
                  className="flex items-center justify-between rounded-md border border-slate-400/15 bg-[#11192C] px-3.5 py-3 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-[#162033]"
                >
                  <span className="truncate">{node.name}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-md border border-slate-400/15 bg-[#11192C]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-400/15 text-[11px] font-medium text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Epic / Name</th>
                  <th className="px-4 py-2.5">Asset Class</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Bid / Ask</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-400/10">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Querying Capital.com market catalog...
                    </td>
                  </tr>
                ) : markets.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Select a category above or run a search to inspect instruments.
                    </td>
                  </tr>
                ) : (
                  markets.map((m) => {
                    const isPinned = snapshot.streamBudget.pinnedEpics.includes(m.epic);
                    const liveQ = snapshot.quotes[m.epic];
                    return (
                      <tr
                        key={m.epic}
                        onClick={() => void handleInspect(m.epic)}
                        className="cursor-pointer hover:bg-[#162033]"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-mono font-semibold text-slate-100">{m.epic}</div>
                          <div className="text-[11px] text-slate-400">{m.instrumentName}</div>
                        </td>
                        <td className="px-4 py-2.5 text-slate-300">{m.instrumentType}</td>
                        <td className="px-4 py-2.5 text-slate-300">{m.marketStatus}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                          {liveQ?.bid ?? m.bid ?? '—'} / {liveQ?.offer ?? m.offer ?? '—'}
                        </td>
                        <td
                          className="px-4 py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handlePin(m.epic, isPinned)}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                                isPinned
                                  ? 'border-blue-500/40 bg-blue-950/30 text-blue-300'
                                  : 'border-slate-400/20 text-slate-300 hover:bg-[#1E293B]'
                              }`}
                            >
                              <Pin className="h-3 w-3" />
                              {isPinned ? 'Pinned' : 'Stream'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInTerminal(m.epic)}
                              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
                            >
                              Trade
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Instrument Specifications Panel */}
        <div className="lg:col-span-4 rounded-md border border-slate-400/15 bg-[#11192C] p-5 h-fit">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Instrument Dealing Rules
          </h2>
          {selectedDetails ? (
            <div className="mt-4 space-y-3 text-xs">
              <div className="border-b border-slate-400/15 pb-3">
                <div className="font-mono text-sm font-semibold text-slate-100">
                  {selectedDetails.epic}
                </div>
                <div className="mt-0.5 text-slate-400">{selectedDetails.instrumentName}</div>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-400">Product Type</span>
                <span className="font-mono text-slate-200">{selectedDetails.instrumentType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Currency</span>
                <span className="font-mono text-slate-200">{selectedDetails.currency ?? 'USD'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Minimum Deal Size</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {selectedDetails.minDealSize ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Maximum Deal Size</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {selectedDetails.maxDealSize ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Margin Factor</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {selectedDetails.marginFactor !== undefined
                    ? `${selectedDetails.marginFactor}${
                        selectedDetails.marginFactorUnit === 'PERCENTAGE' ? '%' : ''
                      }`
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Stop / Limit Eligible</span>
                <span className="font-mono text-slate-200">
                  {selectedDetails.stopLimitEligible ? 'Yes' : 'No'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Guaranteed Stop</span>
                <span className="font-mono text-slate-200">
                  {selectedDetails.guaranteedStopAllowed ? 'Supported' : 'Unavailable'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onOpenInTerminal(selectedDetails.epic)}
                className="mt-4 w-full rounded-md bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                Open {selectedDetails.epic} in Trading Terminal
              </button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">
              Click any instrument row to fetch its live Capital.com margin factor, minimum deal
              size, and stop/limit eligibility.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
