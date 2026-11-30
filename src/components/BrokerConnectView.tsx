import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, RefreshCw, ShieldAlert, CheckCircle2, LogOut } from 'lucide-react';
import type { BrokerEnvironment, BrokerSessionInfo, WorkspaceSnapshot } from '../types/trading';
import { BrokerApiError, connectBroker, disconnectBroker, pingCapitalEndpoint } from '../lib/api';

interface BrokerConnectViewProps {
  session: BrokerSessionInfo | null;
  onConnected: (snapshot: WorkspaceSnapshot) => void;
  onDisconnected: () => void;
  onOpenTerminal?: () => void;
}

export const BrokerConnectView: React.FC<BrokerConnectViewProps> = ({
  session,
  onConnected,
  onDisconnected,
  onOpenTerminal,
}) => {
  const [environment, setEnvironment] = useState<BrokerEnvironment>(
    session?.environment ?? 'demo',
  );
  const [apiKey, setApiKey] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    environment: BrokerEnvironment;
    serverTime: string;
    latencyMs: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const handleProbe = async (env: BrokerEnvironment) => {
    setProbing(true);
    setError(null);
    setErrorCode(null);
    try {
      const res = await pingCapitalEndpoint(env);
      setProbeResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Capital.com endpoint');
    } finally {
      setProbing(false);
    }
  };

  const authenticateAgainst = async (targetEnv: BrokerEnvironment) => {
    setError(null);
    setErrorCode(null);
    setConnecting(true);
    try {
      const { snapshot } = await connectBroker({
        environment: targetEnv,
        apiKey,
        identifier,
        password,
      });
      setPassword('');
      onConnected(snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication with Capital.com failed');
      setErrorCode(err instanceof BrokerApiError ? err.errorCode ?? null : null);
    } finally {
      setConnecting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await authenticateAgainst(environment);
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      await disconnectBroker();
      onDisconnected();
    } finally {
      setDisconnecting(false);
    }
  };

  const activeAccount = session?.accounts.find((a) => a.accountId === session.currentAccountId);

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-400/15 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
            Capital.com Broker Authentication
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Connect directly to Capital.com Demo or Live REST &amp; WebSocket endpoints. Credentials
            remain strictly in server process memory for this session.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleProbe(environment)}
          disabled={probing}
          className="inline-flex items-center gap-2 rounded-md border border-slate-400/20 bg-[#162033] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1E293B] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${probing ? 'animate-spin' : ''}`} />
          Test Endpoint Latency
        </button>
      </div>

      {probeResult && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-500/25 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Capital.com {probeResult.environment.toUpperCase()} gateway reachable
            </span>
          </div>
          <div className="font-mono tabular-nums text-emerald-200">
            Server UTC:{' '}
            {Number.isFinite(Number(probeResult.serverTime))
              ? new Date(Number(probeResult.serverTime)).toISOString().replace('.000Z', 'Z')
              : probeResult.serverTime}{' '}
            · Round-trip: {probeResult.latencyMs} ms
          </div>
        </div>
      )}

      {session?.connected && (
        <div className="mb-8 rounded-md border border-slate-400/15 bg-[#11192C] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-emerald-400">
                Active Session · {session.environment.toUpperCase()} Environment
              </div>
              <div className="mt-1 text-base font-semibold text-slate-100">
                {activeAccount?.accountName ?? session.currentAccountId}
              </div>
              <div className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
                Account ID: {session.currentAccountId} · Currency:{' '}
                {activeAccount?.currency ?? session.currencyIsoCode ?? 'USD'} · Balance:{' '}
                {activeAccount
                  ? `${activeAccount.symbol}${activeAccount.balance.balance.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  : '—'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenTerminal && (
                <button
                  type="button"
                  onClick={onOpenTerminal}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Open Trading Terminal
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={disconnecting}
                className="inline-flex items-center gap-2 rounded-md border border-red-500/30 bg-red-950/30 px-4 py-2 text-xs font-medium text-red-200 transition-colors hover:bg-red-900/40 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                {disconnecting ? 'Disconnecting...' : 'Disconnect Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-3 rounded-md border border-slate-400/15 bg-[#11192C] p-6"
        >
          <div className="mb-5">
            <label className="mb-2 block text-xs font-medium text-slate-300">
              Target Capital.com Environment
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-400/15 bg-[#0B1120] p-1">
              <button
                type="button"
                onClick={() => setEnvironment('demo')}
                className={`rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  environment === 'demo'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Demo Account (Paper / Test)
              </button>
              <button
                type="button"
                onClick={() => setEnvironment('live')}
                className={`rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  environment === 'live'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Live Account (Real Capital)
              </button>
            </div>
            <p className="mt-2 font-mono text-[11px] text-slate-500">
              {environment === 'demo'
                ? 'Endpoint: https://demo-api-capital.backend-capital.com'
                : 'Endpoint: https://api-capital.backend-capital.com'}
            </p>
          </div>

          {environment === 'live' && (
            <div className="mb-5 flex items-start gap-2.5 rounded-md border border-amber-500/30 bg-amber-950/25 px-3.5 py-3 text-xs text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
              <span>
                Live mode connects to Capital.com&apos;s production gateway. Server-side Live order
                routing remains blocked by default unless <code className="text-amber-100">CAP_ALLOW_LIVE_TRADING=true</code>{' '}
                is explicitly enabled, and automated strategies always start disarmed.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-md border border-red-500/35 bg-red-950/35 px-3.5 py-3 text-xs text-red-200 space-y-2"
            >
              <div className="font-medium">{error}</div>
              {(errorCode === 'error.invalid.api.key' || error.includes('error.invalid.api.key')) && (
                <div className="space-y-2 text-[11px] text-red-200/85">
                  <p>
                    Capital.com issues separate API keys for Demo and Live environments. A{' '}
                    {environment === 'demo' ? 'Live' : 'Demo'} API key will return{' '}
                    <code className="text-red-100">error.invalid.api.key</code> when submitted to{' '}
                    {environment.toUpperCase()}. Also verify the key is active (not paused or
                    expired) in Capital.com Settings &gt; API integrations.
                  </p>
                  {apiKey.trim() && identifier.trim() && password && (
                    <button
                      type="button"
                      disabled={connecting}
                      onClick={() => {
                        const altEnv: BrokerEnvironment = environment === 'demo' ? 'live' : 'demo';
                        setEnvironment(altEnv);
                        void authenticateAgainst(altEnv);
                      }}
                      className="rounded border border-red-400/40 bg-red-900/40 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-red-800/50 disabled:opacity-50"
                    >
                      Switch to {environment === 'demo' ? 'LIVE' : 'DEMO'} &amp; Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label htmlFor="cap-api-key" className="mb-1.5 block text-xs font-medium text-slate-300">
                Capital.com API Key (X-CAP-API-KEY)
              </label>
              <input
                id="cap-api-key"
                type="text"
                autoComplete="off"
                required
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Enter your Capital.com API key"
                className="w-full rounded-md border border-slate-400/20 bg-[#0B1120] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cap-identifier" className="mb-1.5 block text-xs font-medium text-slate-300">
                Account Login Identifier (Email)
              </label>
              <input
                id="cap-identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-md border border-slate-400/20 bg-[#0B1120] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cap-password" className="mb-1.5 block text-xs font-medium text-slate-300">
                API Key Custom Password
              </label>
              <div className="relative">
                <input
                  id="cap-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Custom password set for this API key"
                  className="w-full rounded-md border border-slate-400/20 bg-[#0B1120] px-3.5 py-2.5 pr-10 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={connecting}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" />
              {connecting
                ? 'Authenticating & Syncing...'
                : session?.connected
                  ? `Switch & Connect (${environment.toUpperCase()})`
                  : `Connect to Capital.com (${environment.toUpperCase()})`}
            </button>
          </div>
        </form>

        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-5">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Capital.com API Requirements
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-400">
              <li>
                Enable Two-Factor Authentication (2FA) in Capital.com, then generate an API key
                under <span className="text-slate-200">Settings &gt; API integrations</span> with a
                custom API password.
              </li>
              <li>
                ATHEER encrypts your password using Capital.com&apos;s RSA key (
                <code className="text-slate-300">/session/encryptionKey</code>) before opening your
                session.
              </li>
              <li>
                REST keepalive pings run every 4 minutes and WebSocket heartbeats maintain real-time
                quotes across up to 40 simultaneous instruments.
              </li>
              <li>
                Every order executes through Capital.com and verifies final settlement via{' '}
                <code className="text-slate-300">GET /confirms/&#123;dealReference&#125;</code>.
              </li>
            </ul>
          </div>

          <div className="rounded-md border border-slate-400/15 bg-[#11192C] p-5">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Session Security Boundaries
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
              <li>
                Credentials and <code className="text-slate-300">CST</code> /{' '}
                <code className="text-slate-300">X-SECURITY-TOKEN</code> headers stay in server
                memory only and are never saved to browser storage or disk.
              </li>
              <li>
                Switching between Demo and Live closes the active stream and establishes an isolated
                session against the selected endpoint.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
