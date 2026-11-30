import React from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BrainCircuit,
  CandlestickChart,
  Compass,
  Cpu,
  KeyRound,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import type { BrokerSessionInfo, SystemHealth } from '../types/trading';

export type WorkspaceTab =
  | 'terminal'
  | 'intelligence'
  | 'markets'
  | 'strategies'
  | 'orders'
  | 'risk'
  | 'connect';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  session: BrokerSessionInfo | null;
  health: SystemHealth | null;
  firebaseUser?: User | null;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiresSession?: boolean;
}> = [
  { id: 'terminal', label: 'Trading Terminal', icon: CandlestickChart, requiresSession: true },
  { id: 'intelligence', label: 'Market Intelligence', icon: BrainCircuit, requiresSession: true },
  { id: 'markets', label: 'Market Explorer', icon: Compass, requiresSession: true },
  { id: 'strategies', label: 'Strategy Studio', icon: Cpu, requiresSession: true },
  { id: 'orders', label: 'Orders & Positions', icon: Layers, requiresSession: true },
  { id: 'risk', label: 'Risk & Reconciliation', icon: ShieldCheck, requiresSession: true },
  { id: 'connect', label: 'Broker Connection', icon: KeyRound },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  session,
  health,
  firebaseUser,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const activeAccount = session?.accounts.find((a) => a.accountId === session.currentAccountId);
  const connected = Boolean(session?.connected);

  return (
    <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-slate-400/15 bg-[#0F172A]">
      <div className="p-3">
        <div className="mb-2 px-2.5 pt-1 text-[11px] font-medium text-slate-500">
          Workspaces
        </div>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const disabled = Boolean(item.requiresSession && !connected);
            const active = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1E293B] text-slate-100'
                    : disabled
                      ? 'cursor-not-allowed text-slate-600'
                      : 'text-slate-400 hover:bg-[#162033] hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-400' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-400/15 p-4 text-xs space-y-3">
        {connected && activeAccount ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-slate-400">
              <span>Account Equity</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {activeAccount.symbol}
                {activeAccount.balance.balance.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Available</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {activeAccount.symbol}
                {activeAccount.balance.available.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span>Open P&amp;L</span>
              <span
                className={`font-mono tabular-nums ${
                  activeAccount.balance.profitLoss >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {activeAccount.balance.profitLoss >= 0 ? '+' : ''}
                {activeAccount.symbol}
                {activeAccount.balance.profitLoss.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </span>
            </div>
            <div className="border-t border-slate-400/15 pt-2.5 text-[11px] text-slate-400">
              <div className="flex items-center justify-between">
                <span>Live Stream Budget</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {health?.subscribedCount ?? 0} / {health?.maxStreams ?? 40}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <span>Capital.com WS</span>
                <span
                  className={`font-medium ${
                    health?.wsConnected ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {health?.wsConnected ? 'Streaming' : 'Reconnecting'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-slate-500">
            <Activity className="h-4 w-4 shrink-0" />
            <span>Awaiting Capital.com sign-in</span>
          </div>
        )}

        <div className="border-t border-slate-400/15 pt-3">
          {firebaseUser ? (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <div className="truncate font-medium text-emerald-400">Cloud Sync Active</div>
                <div className="truncate text-slate-400">{firebaseUser.email}</div>
              </div>
              {onSignOutGoogle && (
                <button
                  type="button"
                  onClick={onSignOutGoogle}
                  className="shrink-0 rounded border border-slate-400/20 px-2 py-1 text-[11px] text-slate-300 hover:bg-[#1E293B]"
                >
                  Sign Out
                </button>
              )}
            </div>
          ) : (
            onSignInGoogle && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="w-full rounded border border-slate-400/20 bg-[#162033] px-3 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-[#1E293B]"
              >
                Sign In with Google (Sync)
              </button>
            )
          )}
        </div>
      </div>
    </aside>
  );
};
