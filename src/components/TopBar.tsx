import React from 'react';
import { OctagonAlert, KeyRound } from 'lucide-react';
import type { BrokerSessionInfo, SystemHealth } from '../types/trading';
import type { WorkspaceTab } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  session: BrokerSessionInfo | null;
  health: SystemHealth | null;
  onSwitchAccount: (accountId: string) => void;
  onToggleKillSwitch: () => void;
  onOpenConnect: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  terminal: 'Trading Terminal',
  intelligence: 'Market Intelligence',
  markets: 'Market Explorer',
  strategies: 'Strategy Studio',
  orders: 'Orders & Positions',
  risk: 'Risk & Reconciliation',
  connect: 'Broker Connection',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  session,
  health,
  onSwitchAccount,
  onToggleKillSwitch,
  onOpenConnect,
}) => {
  const connected = Boolean(session?.connected);
  const killActive = Boolean(health?.killSwitchActive);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-400/15 bg-[#0F172A] px-6">
      {/* Zone 1: Single text element wordmark */}
      <span className="font-display text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
        ATHEER Trading Pro
      </span>

      {/* Zone 2: Clean workspace context & live account selector */}
      <div className="hidden md:flex items-center gap-6 text-sm text-slate-400 min-w-0">
        <span className="font-medium text-slate-200 whitespace-nowrap shrink-0">
          {TAB_TITLES[activeTab]}
        </span>
        {connected && session && (
          <>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span
              className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                session.environment === 'live' ? 'text-amber-400' : 'text-blue-400'
              }`}
            >
              Capital.com {session.environment === 'live' ? 'Live' : 'Demo'}
            </span>
            {session.accounts.length > 0 && (
              <select
                aria-label="Active Capital.com account"
                value={session.currentAccountId}
                onChange={(e) => onSwitchAccount(e.target.value)}
                className="rounded border border-slate-400/20 bg-[#162033] px-2.5 py-1 text-xs font-medium text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                {session.accounts.map((acc) => (
                  <option key={acc.accountId} value={acc.accountId}>
                    {acc.accountName} ({acc.currency})
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        {connected ? (
          <button
            type="button"
            onClick={onToggleKillSwitch}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              killActive
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'border border-red-500/35 bg-red-950/35 text-red-200 hover:bg-red-900/50'
            }`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {killActive ? 'Kill Switch Active · Resume' : 'Kill Switch'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenConnect}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Connect Broker
          </button>
        )}
      </div>
    </header>
  );
};
