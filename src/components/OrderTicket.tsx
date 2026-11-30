import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ShieldAlert } from 'lucide-react';
import type {
  LiveQuote,
  MarketInstrument,
  OrderDirection,
  OrderLedgerRecord,
  RiskPolicy,
  SystemHealth,
  WorkingOrderType,
} from '../types/trading';
import { submitMarketOrder, submitWorkingOrder } from '../lib/api';

interface OrderTicketProps {
  epic: string | null;
  instrument: MarketInstrument | null;
  quote: LiveQuote | null;
  riskPolicy: RiskPolicy;
  health?: SystemHealth;
  onOrderSubmitted: (record: OrderLedgerRecord) => void;
}

export const OrderTicket: React.FC<OrderTicketProps> = ({
  epic,
  instrument,
  quote,
  riskPolicy,
  health,
  onOrderSubmitted,
}) => {
  const [orderMode, setOrderMode] = useState<'MARKET' | WorkingOrderType>('MARKET');
  const [direction, setDirection] = useState<OrderDirection>('BUY');
  const [size, setSize] = useState<string>('0.1');
  const [entryLevel, setEntryLevel] = useState<string>('');
  const [stopLevel, setStopLevel] = useState<string>('');
  const [profitLevel, setProfitLevel] = useState<string>('');
  const [guaranteedStop, setGuaranteedStop] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const minSize = instrument?.minDealSize ?? 0.01;
  const stopLimitEligible = instrument ? instrument.stopLimitEligible : true;

  useEffect(() => {
    if (instrument?.minDealSize) {
      setSize(String(instrument.minDealSize));
    }
    setEntryLevel('');
    setStopLevel('');
    setProfitLevel('');
    setGuaranteedStop(false);
    setFeedback(null);
  }, [epic, instrument?.minDealSize]);

  const bid = quote?.bid ?? instrument?.bid;
  const offer = quote?.offer ?? instrument?.offer;
  const executionPrice = direction === 'BUY' ? offer : bid;

  const parsedSize = Number(size);
  const sizeInvalid = !Number.isFinite(parsedSize) || parsedSize <= 0;
  const exceedsPolicySize = parsedSize > riskPolicy.maxSingleOrderSize;
  const belowBrokerMin = parsedSize < minSize;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!epic) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      let record: OrderLedgerRecord;
      if (orderMode === 'MARKET') {
        record = await submitMarketOrder({
          epic,
          direction,
          size: parsedSize,
          stopLevel: stopLimitEligible && stopLevel !== '' ? Number(stopLevel) : undefined,
          profitLevel: stopLimitEligible && profitLevel !== '' ? Number(profitLevel) : undefined,
          guaranteedStop: stopLimitEligible ? guaranteedStop : false,
          idempotencyKey,
        });
      } else {
        record = await submitWorkingOrder({
          epic,
          direction,
          size: parsedSize,
          level: Number(entryLevel),
          type: orderMode,
          stopLevel: stopLimitEligible && stopLevel !== '' ? Number(stopLevel) : undefined,
          profitLevel: stopLimitEligible && profitLevel !== '' ? Number(profitLevel) : undefined,
          guaranteedStop: stopLimitEligible ? guaranteedStop : false,
          idempotencyKey,
        });
      }
      onOrderSubmitted(record);
      if (record.state === 'CONFIRMED') {
        setFeedback({
          kind: 'ok',
          text: `Confirmed (${record.dealId ?? record.dealReference ?? record.internalOrderId})`,
        });
      } else {
        setFeedback({
          kind: 'err',
          text: `${record.state}: ${record.reason ?? 'Order rejected'}`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Order submission failed',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex flex-col rounded-md border border-slate-400/15 bg-[#11192C] p-4"
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/15 pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-100">Order Execution</h3>
          <div className="mt-0.5 font-mono text-[11px] text-slate-400">
            {epic ?? 'No instrument'} · Min {minSize} · Max Risk {riskPolicy.maxSingleOrderSize}
          </div>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-3 gap-1 rounded border border-slate-400/15 bg-[#0B1120] p-1">
        {(['MARKET', 'LIMIT', 'STOP'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setOrderMode(mode)}
            className={`rounded py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              orderMode === mode
                ? 'bg-[#1E293B] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {mode === 'MARKET' ? 'Market' : mode === 'LIMIT' ? 'Limit' : 'Stop'}
          </button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setDirection('SELL')}
          className={`flex flex-col items-center rounded border py-2.5 transition-colors ${
            direction === 'SELL'
              ? 'border-red-500/60 bg-red-950/45 text-red-200'
              : 'border-slate-400/15 bg-[#0B1120] text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-medium">
            <ArrowDownRight className="h-3.5 w-3.5" />
            SELL
          </span>
          <span className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {bid !== undefined ? bid : '—'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setDirection('BUY')}
          className={`flex flex-col items-center rounded border py-2.5 transition-colors ${
            direction === 'BUY'
              ? 'border-emerald-500/60 bg-emerald-950/45 text-emerald-200'
              : 'border-slate-400/15 bg-[#0B1120] text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-medium">
            <ArrowUpRight className="h-3.5 w-3.5" />
            BUY
          </span>
          <span className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
            {offer !== undefined ? offer : '—'}
          </span>
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs text-slate-400">Size (Contracts / Units)</label>
          <input
            type="number"
            step="any"
            min={minSize}
            required
            value={size}
            onChange={(e) => setSize(e.target.value)}
            className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
          />
          {(exceedsPolicySize || belowBrokerMin) && (
            <div className="mt-1 text-[11px] text-amber-400">
              {belowBrokerMin
                ? `Below Capital.com minimum deal size (${minSize})`
                : `Exceeds Central Risk single-order cap (${riskPolicy.maxSingleOrderSize})`}
            </div>
          )}
        </div>

        {orderMode !== 'MARKET' && (
          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {orderMode === 'LIMIT' ? 'Limit Entry Level' : 'Stop Trigger Level'}
            </label>
            <input
              type="number"
              step="any"
              required
              value={entryLevel}
              onChange={(e) => setEntryLevel(e.target.value)}
              placeholder={executionPrice !== undefined ? String(executionPrice) : 'Entry price'}
              className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
            />
          </div>
        )}

        {stopLimitEligible ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Stop Loss</label>
              <input
                type="number"
                step="any"
                value={stopLevel}
                onChange={(e) => setStopLevel(e.target.value)}
                placeholder="Optional"
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-2.5 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Take Profit</label>
              <input
                type="number"
                step="any"
                value={profitLevel}
                onChange={(e) => setProfitLevel(e.target.value)}
                placeholder="Optional"
                className="w-full rounded border border-slate-400/20 bg-[#0B1120] px-2.5 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="rounded border border-slate-400/15 bg-[#0B1120] px-3 py-2 text-[11px] text-slate-400">
            Stop-loss &amp; take-profit levels are disabled by Capital.com for non-CFD real share instruments.
          </div>
        )}

        {stopLimitEligible && instrument?.guaranteedStopAllowed && stopLevel !== '' && (
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={guaranteedStop}
              onChange={(e) => setGuaranteedStop(e.target.checked)}
              className="rounded border-slate-600 bg-[#0B1120]"
            />
            Guaranteed Stop (Capital.com slippage protection)
          </label>
        )}
      </div>

      {health && !health.liveExecutionAllowed && (
        <div className="mt-3 flex items-center gap-2 rounded border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
          LIVE order routing is blocked by server safety guard (DEMO verification only).
        </div>
      )}

      {health && !health.wsConnected && (
        <div className="mt-3 flex items-center gap-2 rounded border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
          Capital.com live WebSocket disconnected — new orders blocked by Risk Engine.
        </div>
      )}

      {instrument && instrument.marketStatus.toUpperCase() !== 'TRADEABLE' && (
        <div className="mt-3 flex items-center gap-2 rounded border border-slate-400/25 bg-[#0B1120] px-3 py-2 text-xs text-slate-300">
          Market status: {instrument.marketStatus} (Risk Engine allows TRADEABLE markets only).
        </div>
      )}

      {riskPolicy.killSwitchActive && (
        <div className="mt-3 flex items-center gap-2 rounded border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />
          Kill Switch active — orders blocked by Risk Engine.
        </div>
      )}

      {feedback && (
        <div
          className={`mt-3 rounded border px-3 py-2 text-xs ${
            feedback.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
              : 'border-red-500/30 bg-red-950/30 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <button
        type="submit"
        disabled={
          !epic ||
          submitting ||
          sizeInvalid ||
          riskPolicy.killSwitchActive ||
          (orderMode !== 'MARKET' && entryLevel === '')
        }
        className={`mt-4 w-full rounded-md py-2.5 text-sm font-medium text-white transition-colors disabled:opacity-45 ${
          direction === 'BUY'
            ? 'bg-emerald-600 hover:bg-emerald-500'
            : 'bg-red-600 hover:bg-red-500'
        }`}
      >
        {submitting
          ? 'Validating Risk & Confirming...'
          : `${direction} ${epic ?? ''} (${orderMode})`}
      </button>
    </form>
  );
};
