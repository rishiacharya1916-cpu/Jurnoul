import { memo, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Trash2 } from 'lucide-react';
import type { TradeEntry, TradingAccount } from '../types/journal';

interface LogicMistakesViewProps {
  account: TradingAccount;
  onUpdateTradeNote: (tradeId: string, field: 'logic' | 'mistake', value: string) => void;
  onDeleteTrade: (tradeId: string) => void;
  onResetNotes: () => void;
}

interface TradeNoteCardProps {
  trade: TradeEntry;
  tradeNum: number;
  isExpanded: boolean;
  canDelete: boolean;
  onToggleExpand: (tradeId: string) => void;
  onUpdateTradeNote: (tradeId: string, field: 'logic' | 'mistake', value: string) => void;
  onDeleteTrade: (tradeId: string) => void;
}

const TradeNoteCard = memo(function TradeNoteCard({
  trade,
  tradeNum,
  isExpanded,
  canDelete,
  onToggleExpand,
  onUpdateTradeNote,
  onDeleteTrade,
}: TradeNoteCardProps) {
  const [logicDraft, setLogicDraft] = useState(trade.logic);
  const [mistakeDraft, setMistakeDraft] = useState(trade.mistake);
  const logicTimerRef = useRef<number | null>(null);
  const mistakeTimerRef = useRef<number | null>(null);

  // Sync local draft whenever parent changes externally (reset, undo, restore, account switch)
  useEffect(() => {
    setLogicDraft(trade.logic);
  }, [trade.id, trade.logic]);

  useEffect(() => {
    setMistakeDraft(trade.mistake);
  }, [trade.id, trade.mistake]);

  useEffect(() => {
    return () => {
      if (logicTimerRef.current) window.clearTimeout(logicTimerRef.current);
      if (mistakeTimerRef.current) window.clearTimeout(mistakeTimerRef.current);
    };
  }, []);

  const handleChange = (field: 'logic' | 'mistake', value: string) => {
    if (field === 'logic') {
      setLogicDraft(value);
      if (logicTimerRef.current) window.clearTimeout(logicTimerRef.current);
      logicTimerRef.current = window.setTimeout(() => {
        onUpdateTradeNote(trade.id, 'logic', value);
      }, 140);
    } else {
      setMistakeDraft(value);
      if (mistakeTimerRef.current) window.clearTimeout(mistakeTimerRef.current);
      mistakeTimerRef.current = window.setTimeout(() => {
        onUpdateTradeNote(trade.id, 'mistake', value);
      }, 140);
    }
  };

  const handleBlur = (field: 'logic' | 'mistake') => {
    if (field === 'logic') {
      if (logicTimerRef.current) {
        window.clearTimeout(logicTimerRef.current);
        logicTimerRef.current = null;
      }
      if (logicDraft !== trade.logic) {
        onUpdateTradeNote(trade.id, 'logic', logicDraft);
      }
    } else {
      if (mistakeTimerRef.current) {
        window.clearTimeout(mistakeTimerRef.current);
        mistakeTimerRef.current = null;
      }
      if (mistakeDraft !== trade.mistake) {
        onUpdateTradeNote(trade.id, 'mistake', mistakeDraft);
      }
    }
  };

  return (
    <article className="perf-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-extrabold text-[#0f172a] tabular-nums">
            Trade #{tradeNum}
          </h3>
          {trade.status !== 'pending' && (
            <span
              className={`text-xs font-semibold ${
                trade.status === 'win' ? 'text-[#008f4c]' : 'text-[#c22333]'
              }`}
            >
              · {trade.status === 'win' ? 'Win' : 'Loss'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} trade #${tradeNum}`}
            onClick={() => onToggleExpand(trade.id)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#d8dce3] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#edf1f7] cursor-pointer whitespace-nowrap"
          >
            {isExpanded ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
          </button>

          <button
            type="button"
            aria-label={`Delete trade #${tradeNum}`}
            disabled={!canDelete}
            onClick={() => onDeleteTrade(trade.id)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#ecc4c8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#c22333] transition-colors hover:bg-[#fef2f2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="mt-3 space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        <div>
          <label
            htmlFor={`logic-${trade.id}`}
            className="block text-xs font-bold text-[#0f172a]"
          >
            Trade logic
          </label>
          {isExpanded ? (
            <textarea
              id={`logic-${trade.id}`}
              rows={4}
              value={logicDraft}
              onChange={(e) => handleChange('logic', e.target.value)}
              onBlur={() => handleBlur('logic')}
              placeholder="Enter trade logic..."
              className="mt-1.5 w-full resize-y rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
            />
          ) : (
            <input
              id={`logic-${trade.id}`}
              type="text"
              value={logicDraft}
              onChange={(e) => handleChange('logic', e.target.value)}
              onBlur={() => handleBlur('logic')}
              placeholder="Enter trade logic..."
              className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-medium text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
            />
          )}
        </div>

        <div>
          <label
            htmlFor={`mistake-${trade.id}`}
            className="block text-xs font-bold text-[#0f172a]"
          >
            Mistake
          </label>
          {isExpanded ? (
            <textarea
              id={`mistake-${trade.id}`}
              rows={4}
              value={mistakeDraft}
              onChange={(e) => handleChange('mistake', e.target.value)}
              onBlur={() => handleBlur('mistake')}
              placeholder="Enter mistake..."
              className="mt-1.5 w-full resize-y rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 py-2.5 text-sm font-medium text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
            />
          ) : (
            <input
              id={`mistake-${trade.id}`}
              type="text"
              value={mistakeDraft}
              onChange={(e) => handleChange('mistake', e.target.value)}
              onBlur={() => handleBlur('mistake')}
              placeholder="Enter mistake..."
              className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-medium text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
            />
          )}
        </div>
      </div>
    </article>
  );
});

export const LogicMistakesView = memo(function LogicMistakesView({
  account,
  onUpdateTradeNote,
  onDeleteTrade,
  onResetNotes,
}: LogicMistakesViewProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const allExpanded =
    account.trades.length > 0 && account.trades.every((t) => expandedIds.has(t.id));

  const hasAnyNotes = account.trades.some(
    (t) => t.logic.trim().length > 0 || t.mistake.trim().length > 0
  );

  const toggleExpand = (tradeId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tradeId)) {
        next.delete(tradeId);
      } else {
        next.add(tradeId);
      }
      return next;
    });
  };

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(account.trades.map((t) => t.id)));
    }
  };

  return (
    <section
      aria-labelledby="logic-heading"
      className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#e5e7eb] px-4 py-3.5">
        <div className="min-w-0">
          <h2 id="logic-heading" className="truncate text-sm font-bold text-[#0f172a]">
            {account.name} — Logic &amp; Mistakes
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#64748b] tabular-nums">
            {account.trades.length} trades synced
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onResetNotes}
            disabled={!hasAnyNotes}
            aria-label="Reset logic and mistakes"
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#cfd5df] bg-[#f8fafc] px-3 py-2 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#edf1f7] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2654d5] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={toggleExpandAll}
            className="min-h-[38px] shrink-0 whitespace-nowrap rounded-xl border border-[#cfd5df] bg-[#f8fafc] px-3.5 py-2 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2654d5] cursor-pointer"
          >
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#e5e7eb]">
        {account.trades.map((trade, index) => (
          <TradeNoteCard
            key={trade.id}
            trade={trade}
            tradeNum={index + 1}
            isExpanded={expandedIds.has(trade.id)}
            canDelete={account.trades.length > 1}
            onToggleExpand={toggleExpand}
            onUpdateTradeNote={onUpdateTradeNote}
            onDeleteTrade={onDeleteTrade}
          />
        ))}
      </div>
    </section>
  );
});
