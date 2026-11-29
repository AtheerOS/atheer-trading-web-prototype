import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  openWorkspaceSocket,
  selectChartInstrument,
  setSessionToken,
  switchBrokerAccount,
  toggleKillSwitch,
} from './lib/api';
import { BrokerConnectView } from './components/BrokerConnectView';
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
