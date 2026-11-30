import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import type {
  ChartResolution,
  ClientSentiment,
  OhlcCandle,
  OrderLedgerRecord,
  WorkspaceSnapshot,
} from './types/trading';
import {
  fetchWorkspaceSnapshot,
  getSessionToken,
  hydrateWorkspaceState,
  openWorkspaceSocket,
  selectChartInstrument,
  setSessionToken,
  switchBrokerAccount,
  toggleKillSwitch,
} from './lib/api';
import { auth, googleProvider } from './lib/firebase';
import {
  deleteStrategyFromFirestore,
  ensureUserWorkspaceDocs,
  loadHydrationPayload,
  syncLifecycleEventToFirestore,
  syncOrderLedgerToFirestore,
  syncReconciliationToFirestore,
  syncRegimeSnapshotToFirestore,
  syncRiskAuditToFirestore,
  syncRiskPolicyToFirestore,
  syncStrategyToFirestore,
} from './lib/firestoreStore';
import { BrokerConnectView } from './components/BrokerConnectView';
import { MarketIntelligenceWorkspace } from './components/MarketIntelligenceWorkspace';
import { MarketsWorkspace } from './components/MarketsWorkspace';
import { OrdersPositionsWorkspace } from './components/OrdersPositionsWorkspace';
import { RiskCenterWorkspace } from './components/RiskCenterWorkspace';
import { Sidebar, type WorkspaceTab } from './components/Sidebar';
import { StrategiesWorkspace } from './components/StrategiesWorkspace';
import { TerminalWorkspace } from './components/TerminalWorkspace';
import { TopBar } from './components/TopBar';

export default function App() {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('connect');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  const [activeEpic, setActiveEpic] = useState<string | null>(null);
  const [activeResolution, setActiveResolution] = useState<ChartResolution>('MINUTE_15');
  const [candles, setCandles] = useState<OhlcCandle[]>([]);
  const [sentiment, setSentiment] = useState<ClientSentiment | null>(null);
  const [chartLoading, setChartLoading] = useState(false);

  const activeChartRef = useRef<{ epic: string | null; resolution: ChartResolution }>({
    epic: null,
    resolution: 'MINUTE_15',
  });
  activeChartRef.current = { epic: activeEpic, resolution: activeResolution };

  // Refs to avoid redundant Firestore writes on periodic broadcasts
  const hydratedKeyRef = useRef<string | null>(null);
  const syncedStrategiesRef = useRef<Map<string, string>>(new Map());
  const syncedRiskPolicyRef = useRef<string>('');
  const syncedOrdersRef = useRef<Map<string, string>>(new Map());
  const syncedAuditsRef = useRef<Set<string>>(new Set());
  const syncedLifecycleRef = useRef<Set<string>>(new Set());
  const syncedRegimesRef = useRef<Map<string, { sig: string; at: number }>>(new Map());
  const syncedReconRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        hydratedKeyRef.current = null;
        syncedStrategiesRef.current.clear();
        syncedRiskPolicyRef.current = '';
        syncedOrdersRef.current.clear();
        syncedAuditsRef.current.clear();
        syncedLifecycleRef.current.clear();
        syncedRegimesRef.current.clear();
        syncedReconRef.current = { sig: '', at: 0 };
      } else if (user.emailVerified) {
        void ensureUserWorkspaceDocs(user, 'demo').catch(() => undefined);
      }
    });
    return () => unsub();
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      // User closed popup or auth cancelled
    }
  }, []);

  const handleSignOutGoogle = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore sign-out error
    }
  }, []);

  const loadChartData = useCallback(async (epic: string, resolution: ChartResolution) => {
    setChartLoading(true);
    setActiveEpic(epic);
    setActiveResolution(resolution);
    try {
      const res = await selectChartInstrument(epic, resolution);
      setCandles(res.candles);
      setSentiment(res.sentiment);
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              instruments: {
                ...prev.instruments,
                [res.instrument.epic]: res.instrument,
              },
            }
          : prev,
      );
    } catch {
      // Keep chart empty rather than crashing transition when weekend/closed epic fails
      setCandles([]);
    } finally {
      setChartLoading(false);
    }
  }, []);

  const refreshSnapshot = useCallback(async () => {
    if (!getSessionToken()) return;
    try {
      const next = await fetchWorkspaceSnapshot();
      setSnapshot(next);
    } catch {
      // ignore transient error
    }
  }, []);

  // Hydrate server session from Firestore once both Firebase verified user & Capital.com session exist
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !snapshot?.session.connected || !getSessionToken()) return;
    const key = `${firebaseUser.uid}:${snapshot.session.currentAccountId}:${snapshot.session.environment}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;

    void (async () => {
      try {
        await ensureUserWorkspaceDocs(firebaseUser, snapshot.session.environment);
        const payload = await loadHydrationPayload(firebaseUser.uid);
        if (
          payload.strategies.length > 0 ||
          payload.riskPolicy ||
          payload.orderLedger.length > 0 ||
          payload.riskAudits.length > 0 ||
          payload.lifecycleEvents.length > 0
        ) {
          const updated = await hydrateWorkspaceState(payload);
          setSnapshot(updated);
        }
      } catch {
        // Non-blocking cloud sync hydration
      }
    })();
  }, [
    firebaseUser,
    snapshot?.session.connected,
    snapshot?.session.currentAccountId,
    snapshot?.session.environment,
  ]);

  // Background delta sync of state & audit records to Firestore when verified Google user is signed in
  useEffect(() => {
    if (!firebaseUser?.emailVerified || !snapshot?.session.connected) return;
    const uid = firebaseUser.uid;
    const env = snapshot.session.environment;

    void (async () => {
      try {
        await ensureUserWorkspaceDocs(firebaseUser, env);

        for (const strat of snapshot.strategies) {
          const sig = JSON.stringify({
            name: strat.name,
            epic: strat.epic,
            resolution: strat.resolution,
            orderSize: strat.orderSize,
            maxCapitalExposure: strat.maxCapitalExposure,
            enabled: strat.enabled,
            armed: strat.armed,
            version: strat.version ?? 1,
            orchestratorStatus: strat.orchestratorStatus,
            lastBacktest: strat.lastBacktest ?? null,
            parameters: strat.parameters,
          });
          if (syncedStrategiesRef.current.get(strat.id) !== sig) {
            syncedStrategiesRef.current.set(strat.id, sig);
            await syncStrategyToFirestore(uid, strat);
          }
        }

        const policySig = JSON.stringify(snapshot.riskPolicy);
        if (syncedRiskPolicyRef.current !== policySig) {
          syncedRiskPolicyRef.current = policySig;
          await syncRiskPolicyToFirestore(uid, snapshot.riskPolicy);
        }

        for (const order of snapshot.orderLedger.slice(0, 30)) {
          const sig = `${order.state}:${order.updatedAt}:${order.dealId ?? ''}`;
          if (syncedOrdersRef.current.get(order.internalOrderId) !== sig) {
            syncedOrdersRef.current.set(order.internalOrderId, sig);
            await syncOrderLedgerToFirestore(uid, order);
          }
        }

        for (const audit of snapshot.riskAudits.slice(0, 25)) {
          if (!syncedAuditsRef.current.has(audit.id)) {
            syncedAuditsRef.current.add(audit.id);
            await syncRiskAuditToFirestore(uid, audit);
          }
        }

        for (const evt of (snapshot.lifecycleEvents ?? []).slice(0, 25)) {
          if (!syncedLifecycleRef.current.has(evt.eventId)) {
            syncedLifecycleRef.current.add(evt.eventId);
            await syncLifecycleEventToFirestore(uid, evt);
          }
        }

        const now = Date.now();
        for (const report of Object.values(snapshot.marketIntelligence ?? {})) {
          const sig = `${report.regime}:${report.trendDirection}:${report.volatilityState}`;
          const prev = syncedRegimesRef.current.get(report.epic);
          if (!prev || prev.sig !== sig || now - prev.at > 5 * 60_000) {
            syncedRegimesRef.current.set(report.epic, { sig, at: now });
            await syncRegimeSnapshotToFirestore(uid, report);
          }
        }

        if (snapshot.reconciliation) {
          const r = snapshot.reconciliation;
          const sig = `${r.inSync}:${r.brokerPositionCount}:${r.brokerWorkingOrderCount}:${r.unresolvedOrdersCount}:${r.discrepancies.join('|')}`;
          const prev = syncedReconRef.current;
          if (!r.inSync || prev.sig !== sig || now - prev.at > 120_000) {
            syncedReconRef.current = { sig, at: now };
            await syncReconciliationToFirestore(uid, r);
          }
        }
      } catch {
        // Error handler in firestoreStore already formats diagnostics cleanly
      }
    })();
  }, [firebaseUser, snapshot]);

  // Connect local WebSocket fan-out whenever authenticated
  useEffect(() => {
    const token = getSessionToken();
    if (!snapshot?.session.connected || !token) return;

    const closeWs = openWorkspaceSocket(
      token,
      (event) => {
        switch (event.type) {
          case 'snapshot':
            setSnapshot(event.payload);
            break;
          case 'quote':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    quotes: {
                      ...prev.quotes,
                      [event.payload.epic]: event.payload,
                    },
                  }
                : prev,
            );
            break;
          case 'candle': {
            const cur = activeChartRef.current;
            if (
              event.payload.epic === cur.epic &&
              event.payload.resolution === cur.resolution
            ) {
              setCandles((prev) => {
                const next = [...prev];
                const incoming = event.payload.candle;
                if (next.length > 0 && next[next.length - 1].time === incoming.time) {
                  next[next.length - 1] = incoming;
                  return next;
                }
                if (next.length === 0 || incoming.time > next[next.length - 1].time) {
                  next.push(incoming);
                  if (next.length > 1000) next.shift();
                  return next;
                }
                return prev;
              });
            }
            break;
          }
          case 'strategies':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    strategies: event.payload.strategies,
                    signals: event.payload.signals,
                  }
                : prev,
            );
            break;
          case 'orders':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    orderLedger: event.payload.orderLedger,
                    positions: event.payload.positions,
                    workingOrders: event.payload.workingOrders,
                  }
                : prev,
            );
            break;
          case 'risk':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    riskPolicy: event.payload.riskPolicy,
                    riskAudits: event.payload.riskAudits,
                  }
                : prev,
            );
            break;
          case 'intelligence':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    marketIntelligence: event.payload.marketIntelligence,
                    correlations: event.payload.correlations,
                  }
                : prev,
            );
            break;
          case 'lifecycle':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    lifecycleStates: event.payload.lifecycleStates,
                    lifecycleEvents: event.payload.lifecycleEvents,
                  }
                : prev,
            );
            break;
          case 'ai_advisory':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    aiAdvisory: event.payload,
                  }
                : prev,
            );
            break;
          case 'reconciliation':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    reconciliation: event.payload,
                  }
                : prev,
            );
            break;
          case 'health':
            setSnapshot((prev) =>
              prev
                ? {
                    ...prev,
                    health: event.payload,
                  }
                : prev,
            );
            break;
          case 'session_closed':
            setSessionToken(null);
            setSnapshot(null);
            setActiveTab('connect');
            break;
        }
      },
      () => {
        // WS connectivity tracked via server health payload
      },
    );

    return () => {
      closeWs();
    };
  }, [snapshot?.session.connected, snapshot?.session.currentAccountId]);

  const handleBrokerConnected = (nextSnapshot: WorkspaceSnapshot) => {
    setSnapshot(nextSnapshot);
    setActiveTab('terminal');
    const initialEpic =
      nextSnapshot.streamBudget.activeChartEpic ??
      nextSnapshot.streamBudget.pinnedEpics[0] ??
      Object.keys(nextSnapshot.instruments)[0] ??
      null;
    const initialRes = nextSnapshot.streamBudget.activeChartResolution ?? 'MINUTE_15';
    if (initialEpic) {
      void loadChartData(initialEpic, initialRes);
    }
  };

  const handleBrokerDisconnected = () => {
    setSnapshot(null);
    setCandles([]);
    setActiveEpic(null);
    hydratedKeyRef.current = null;
    setActiveTab('connect');
  };

  const handleSwitchAccount = async (accountId: string) => {
    try {
      const updatedSession = await switchBrokerAccount(accountId);
      setSnapshot((prev) => (prev ? { ...prev, session: updatedSession } : prev));
      void refreshSnapshot();
    } catch {
      // handled in UI
    }
  };

  const handleToggleKillSwitch = async () => {
    if (!snapshot) return;
    const res = await toggleKillSwitch(!snapshot.riskPolicy.killSwitchActive);
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            riskPolicy: res.riskPolicy,
            strategies: res.strategies,
          }
        : prev,
    );
  };

  const handleOrderSubmitted = (record: OrderLedgerRecord) => {
    setSnapshot((prev) => {
      if (!prev) return prev;
      const filtered = prev.orderLedger.filter(
        (o) => o.internalOrderId !== record.internalOrderId,
      );
      return {
        ...prev,
        orderLedger: [record, ...filtered],
      };
    });
    void refreshSnapshot();
  };

  const handleStrategyDeleted = (strategyId: string) => {
    syncedStrategiesRef.current.delete(strategyId);
    if (firebaseUser?.emailVerified) {
      void deleteStrategyFromFirestore(firebaseUser.uid, strategyId).catch(() => undefined);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0B1120] text-slate-100">
      <TopBar
        activeTab={activeTab}
        session={snapshot?.session ?? null}
        health={snapshot?.health ?? null}
        onSwitchAccount={(id) => void handleSwitchAccount(id)}
        onToggleKillSwitch={() => void handleToggleKillSwitch()}
        onOpenConnect={() => setActiveTab('connect')}
      />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          session={snapshot?.session ?? null}
          health={snapshot?.health ?? null}
          firebaseUser={firebaseUser}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignOutGoogle={() => void handleSignOutGoogle()}
        />

        <main className="flex-1 overflow-y-auto bg-[#0B1120]">
          {activeTab === 'connect' || !snapshot?.session.connected ? (
            <BrokerConnectView
              session={snapshot?.session ?? null}
              onConnected={handleBrokerConnected}
              onDisconnected={handleBrokerDisconnected}
              onOpenTerminal={() => setActiveTab('terminal')}
            />
          ) : activeTab === 'terminal' ? (
            <TerminalWorkspace
              snapshot={snapshot}
              activeEpic={activeEpic}
              activeResolution={activeResolution}
              candles={candles}
              sentiment={sentiment}
              chartLoading={chartLoading}
              onSelectInstrument={(epic, res) =>
                void loadChartData(epic, res ?? activeResolution)
              }
              onOrderSubmitted={handleOrderSubmitted}
              onRefreshSnapshot={() => void refreshSnapshot()}
            />
          ) : activeTab === 'intelligence' ? (
            <MarketIntelligenceWorkspace
              snapshot={snapshot}
              activeEpic={activeEpic}
              activeResolution={activeResolution}
              onRefreshSnapshot={() => void refreshSnapshot()}
              onOpenInTerminal={(epic) => {
                setActiveTab('terminal');
                void loadChartData(epic, activeResolution);
              }}
            />
          ) : activeTab === 'markets' ? (
            <MarketsWorkspace
              snapshot={snapshot}
              onOpenInTerminal={(epic) => {
                setActiveTab('terminal');
                void loadChartData(epic, activeResolution);
              }}
              onRefreshSnapshot={() => void refreshSnapshot()}
            />
          ) : activeTab === 'strategies' ? (
            <StrategiesWorkspace
              snapshot={snapshot}
              onStrategiesChanged={() => void refreshSnapshot()}
              onStrategyDeleted={handleStrategyDeleted}
            />
          ) : activeTab === 'orders' ? (
            <OrdersPositionsWorkspace
              snapshot={snapshot}
              onRefreshSnapshot={() => void refreshSnapshot()}
            />
          ) : (
            <RiskCenterWorkspace
              snapshot={snapshot}
              onUpdated={() => void refreshSnapshot()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
