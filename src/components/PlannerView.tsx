import { memo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type {
  AccountMetrics,
  AccountSettings,
  CalculatedTradeRow,
  Currency,
  TradeStatus,
  TradingAccount,
} from '../types/journal';
import { formatCurrencyValue } from '../utils/journalMath';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface TradeSheetRowProps {
  row: CalculatedTradeRow;
  primary: Currency;
  secondary: Currency;
  rate: number;
  onToggleTrade: (tradeId: string, status: Exclude<TradeStatus, 'pending'>) => void;
}

const TradeSheetRow = memo(function TradeSheetRow({
  row,
  primary,
  secondary,
  rate,
  onToggleTrade,
}: TradeSheetRowProps) {
  const isWin = row.trade.status === 'win';
  const isLoss = row.trade.status === 'loss';

  return (
    <tr
      className={`perf-row transition-colors duration-100 ${
        isWin
          ? 'bg-[#f0fdf4]/70'
          : isLoss
            ? 'bg-[#fef2f2]/70'
            : 'hover:bg-[#f8fafc]'
      }`}
    >
      <td className="py-3 pl-4 pr-2 text-xs font-extrabold text-[#0f172a] tabular-nums whitespace-nowrap">
        #{row.index}
      </td>
      <td className="px-2 py-3 text-sm font-semibold text-[#0f172a] tabular-nums whitespace-nowrap">
        {formatCurrencyValue(row.startInr, primary, rate)}
      </td>
      <td className="px-1 py-1 text-center">
        <button
          type="button"
          role="checkbox"
          aria-checked={isWin}
          aria-label={`Mark trade #${row.index} as win`}
          onClick={() => onToggleTrade(row.trade.id, 'win')}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008f4c] cursor-pointer"
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-md border transition-colors duration-100 ${
              isWin
                ? 'border-[#008f4c] bg-[#008f4c] text-white'
                : 'border-[#c8d0dc] bg-white hover:border-[#008f4c]'
            }`}
          >
            {isWin && <Check className="h-4 w-4 stroke-[3]" aria-hidden="true" />}
          </span>
        </button>
      </td>
      <td className="px-1 py-1 text-center">
        <button
          type="button"
          role="checkbox"
          aria-checked={isLoss}
          aria-label={`Mark trade #${row.index} as loss`}
          onClick={() => onToggleTrade(row.trade.id, 'loss')}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c22333] cursor-pointer"
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-md border transition-colors duration-100 ${
              isLoss
                ? 'border-[#c22333] bg-[#c22333] text-white'
                : 'border-[#c8d0dc] bg-white hover:border-[#c22333]'
            }`}
          >
            {isLoss && <X className="h-4 w-4 stroke-[3]" aria-hidden="true" />}
          </span>
        </button>
      </td>
      <td
        className={`hidden px-2 py-3 text-right text-sm font-semibold tabular-nums whitespace-nowrap sm:table-cell ${
          isWin
            ? 'text-[#008f4c]'
            : isLoss
              ? 'text-[#c22333]'
              : 'text-[#94a3b8]'
        }`}
      >
        {formatCurrencyValue(row.endInr, primary, rate)}
      </td>
      <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
        <div className="text-sm font-bold text-[#0f172a] tabular-nums">
          {formatCurrencyValue(row.tpInr, primary, rate)}
        </div>
        <div className="text-[11px] font-medium text-[#64748b] tabular-nums">
          {formatCurrencyValue(row.tpInr, secondary, rate, { approx: true })}
        </div>
      </td>
    </tr>
  );
});

interface PlannerViewProps {
  account: TradingAccount;
  metrics: AccountMetrics;
  isRefreshingRate: boolean;
  rateMeta?: { source: string; updatedAt: string } | null;
  onRefreshRate: () => void;
  onUpdateSettings: (patch: Partial<AccountSettings>) => void;
  onToggleTrade: (tradeId: string, status: Exclude<TradeStatus, 'pending'>) => void;
  onResetTicks: () => void;
  onResetAll: () => void;
  onExportBackup: () => void;
  onCopyBackup: () => Promise<boolean>;
  onImportBackup: (file: File) => void;
}

export const PlannerView = memo(function PlannerView({
  account,
  metrics,
  isRefreshingRate,
  rateMeta,
  onRefreshRate,
  onUpdateSettings,
  onToggleTrade,
  onResetTicks,
  onResetAll,
  onExportBackup,
  onCopyBackup,
  onImportBackup,
}: PlannerViewProps) {
  const { settings } = account;
  const primary: Currency = settings.displayCurrency;
  const secondary: Currency = primary === 'INR' ? 'USDT' : 'INR';
  const rate = settings.usdtInrRate;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const isOnline = useOnlineStatus();

  const netPlClass =
    metrics.netPlInr < -0.0001
      ? 'text-[#c22333]'
      : 'text-[#008f4c]';

  const handleNumberChange = (
    key: keyof Pick<
      AccountSettings,
      'startingCapital' | 'tradeCount' | 'profitPerWinPct' | 'lossPerFailPct' | 'tpTargetPct' | 'usdtInrRate'
    >,
    rawValue: string
  ) => {
    const parsed = parseFloat(rawValue);
    if (key === 'tradeCount') {
      if (Number.isNaN(parsed)) return;
      onUpdateSettings({ tradeCount: Math.min(500, Math.max(1, Math.round(parsed))) });
      return;
    }
    if (key === 'usdtInrRate') {
      if (Number.isNaN(parsed) || parsed <= 0) return;
      onUpdateSettings({ usdtInrRate: parsed });
      return;
    }
    onUpdateSettings({ [key]: Number.isNaN(parsed) ? 0 : Math.max(0, parsed) });
  };

  const handleCopy = async () => {
    const ok = await onCopyBackup();
    setBackupMsg(ok ? 'Backup JSON copied to clipboard.' : 'Could not copy automatically.');
    setTimeout(() => setBackupMsg(''), 3000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportBackup(file);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-4 lg:space-y-0">
      {/* Left column on desktop: Summary + Settings */}
      <div className="space-y-4 lg:col-span-5">
        {/* Account Summary Card */}
        <section
          aria-labelledby="summary-heading"
          className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#e5e7eb] px-4 py-3">
            <h2 id="summary-heading" className="truncate text-sm font-bold text-[#0f172a]">
              Account Summary — {account.name}
            </h2>
            <span className="shrink-0 whitespace-nowrap text-xs font-bold text-[#0f172a] tabular-nums">
              {metrics.tradesDone} / {metrics.totalTrades} done
            </span>
          </div>

          <div className="grid grid-cols-2">
            <div className="border-b border-[#eef1f5] p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Current balance</div>
              <div
                data-testid="summary-current-balance"
                className="mt-1 text-base font-extrabold text-[#0f172a] tabular-nums"
              >
                {formatCurrencyValue(metrics.currentBalanceInr, primary, rate)}
              </div>
              <div className="mt-0.5 text-xs text-[#64748b] tabular-nums">
                {formatCurrencyValue(metrics.currentBalanceInr, secondary, rate, { approx: true })}
              </div>
            </div>

            <div className="border-b border-[#eef1f5] p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Net P/L</div>
              <div
                data-testid="summary-net-pl"
                className={`mt-1 text-base font-extrabold tabular-nums ${netPlClass}`}
              >
                {formatCurrencyValue(metrics.netPlInr, primary, rate, { signed: true })} (
                {metrics.netPlPct.toFixed(2)}%)
              </div>
              <div className="mt-0.5 text-xs text-[#64748b] tabular-nums">
                {formatCurrencyValue(metrics.netPlInr, secondary, rate, { approx: true })}
              </div>
            </div>

            <div className="border-b border-[#eef1f5] p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Projected final*</div>
              <div
                data-testid="summary-projected-final"
                className="mt-1 text-base font-extrabold text-[#0f172a] tabular-nums"
              >
                {formatCurrencyValue(metrics.projectedFinalInr, primary, rate)}
              </div>
              <div className="mt-0.5 text-xs text-[#64748b] tabular-nums">
                {formatCurrencyValue(metrics.projectedFinalInr, secondary, rate, { approx: true })}
              </div>
            </div>

            <div className="border-b border-[#eef1f5] p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Wins / Losses</div>
              <div
                data-testid="summary-wins-losses"
                className="mt-1 text-base font-extrabold tabular-nums"
              >
                <span className="text-[#008f4c]">{metrics.wins}</span>
                <span className="mx-1 text-[#0f172a]">/</span>
                <span className="text-[#c22333]">{metrics.losses}</span>
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Win rate</div>
              <div
                data-testid="summary-win-rate"
                className="mt-1 text-base font-extrabold text-[#0f172a] tabular-nums"
              >
                {metrics.winRatePct === null ? '—' : `${metrics.winRatePct.toFixed(1)}%`}
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs font-semibold text-[#1e293b]">Trades done</div>
              <div
                data-testid="summary-trades-done"
                className="mt-1 text-base font-extrabold text-[#0f172a] tabular-nums"
              >
                {metrics.tradesDone} / {metrics.totalTrades}
              </div>
            </div>
          </div>
        </section>

        {/* Account Settings Card */}
        <section
          aria-labelledby="settings-heading"
          className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white"
        >
          <div className="border-b border-[#e5e7eb] px-4 py-3">
            <h2 id="settings-heading" className="text-sm font-bold text-[#0f172a]">
              Account Settings
            </h2>
          </div>

          <div className="space-y-4 p-4">
            {/* Starting capital */}
            <div>
              <label
                htmlFor="starting-capital"
                className="block text-xs font-bold text-[#1e293b]"
              >
                Starting capital
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="starting-capital"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={settings.startingCapital}
                  onChange={(e) => handleNumberChange('startingCapital', e.target.value)}
                  className="h-11 min-w-0 flex-1 rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
                <div className="relative w-24 shrink-0">
                  <select
                    aria-label="Starting capital currency"
                    value={settings.capitalCurrency}
                    onChange={(e) =>
                      onUpdateSettings({ capitalCurrency: e.target.value as Currency })
                    }
                    className="h-11 w-full appearance-none rounded-xl border border-[#cfd5df] bg-[#f4f5f8] pl-3.5 pr-8 text-sm font-semibold text-[#0f172a] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15 cursor-pointer"
                  >
                    <option value="INR">INR</option>
                    <option value="USDT">USDT</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* 2-column settings grid */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="trade-count"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  Number of trades
                </label>
                <input
                  id="trade-count"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="500"
                  value={settings.tradeCount}
                  onChange={(e) => handleNumberChange('tradeCount', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="profit-win"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  Profit per win (%)
                </label>
                <input
                  id="profit-win"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={settings.profitPerWinPct}
                  onChange={(e) => handleNumberChange('profitPerWinPct', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="loss-fail"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  Loss per fail (%)
                </label>
                <input
                  id="loss-fail"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={settings.lossPerFailPct}
                  onChange={(e) => handleNumberChange('lossPerFailPct', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="tp-target"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  TP target (%)
                </label>
                <input
                  id="tp-target"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={settings.tpTargetPct}
                  onChange={(e) => handleNumberChange('tpTargetPct', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="display-currency"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  Show amounts in
                </label>
                <div className="relative mt-1.5">
                  <select
                    id="display-currency"
                    value={settings.displayCurrency}
                    onChange={(e) =>
                      onUpdateSettings({ displayCurrency: e.target.value as Currency })
                    }
                    className="h-11 w-full appearance-none rounded-xl border border-[#cfd5df] bg-[#f4f5f8] pl-3.5 pr-9 text-sm font-semibold text-[#0f172a] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15 cursor-pointer"
                  >
                    <option value="INR">INR</option>
                    <option value="USDT">USDT</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="usdt-inr-rate"
                  className="block text-xs font-bold text-[#1e293b]"
                >
                  USDT/INR (₹)
                </label>
                <input
                  id="usdt-inr-rate"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="any"
                  value={settings.usdtInrRate}
                  onChange={(e) => handleNumberChange('usdtInrRate', e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
                />
              </div>
            </div>

            {/* 1 USDT = INR field */}
            <div>
              <label
                htmlFor="one-usdt-inr"
                className="block text-xs font-bold text-[#1e293b]"
              >
                1 USDT = INR
              </label>
              <input
                id="one-usdt-inr"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                value={settings.usdtInrRate}
                onChange={(e) => handleNumberChange('usdtInrRate', e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-semibold text-[#0f172a] tabular-nums outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
              />
            </div>

            {/* Auto-update live Tether checkbox + manual refresh */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex cursor-pointer select-none items-center gap-2.5 text-xs font-semibold text-[#1e293b]">
                <input
                  type="checkbox"
                  checked={settings.autoUpdateRate}
                  onChange={(e) => onUpdateSettings({ autoUpdateRate: e.target.checked })}
                  className="h-4.5 w-4.5 rounded border-[#94a3b8] accent-[#2654d5] cursor-pointer"
                />
                <span>Auto-update live Tether rates (every 30s)</span>
              </label>
              <button
                type="button"
                onClick={onRefreshRate}
                disabled={isRefreshingRate || !isOnline}
                aria-label="Refresh live USDT/INR rate"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#cfd5df] bg-[#f8fafc] px-2.5 py-1 text-[11px] font-bold text-[#1e293b] transition-colors hover:bg-[#edf1f7] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3 w-3 text-[#2654d5] ${isRefreshingRate ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isRefreshingRate ? 'Updating…' : isOnline ? 'Refresh' : 'Offline'}</span>
              </button>
            </div>
            {!isOnline ? (
              <p className="text-[11px] text-[#64748b] tabular-nums">
                Offline · using saved rate ₹{settings.usdtInrRate.toFixed(2)}
              </p>
            ) : (
              rateMeta && (
                <p className="text-[11px] text-[#64748b] tabular-nums">
                  Live via {rateMeta.source} · updated{' '}
                  {new Date(rateMeta.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </p>
              )
            )}
          </div>
        </section>
      </div>

      {/* Right column on desktop: Trade Sheet */}
      <section
        aria-labelledby="trade-sheet-heading"
        className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white lg:col-span-7"
      >
        <div className="border-b border-[#e5e7eb] px-4 py-3">
          <h2 id="trade-sheet-heading" className="text-sm font-bold text-[#0f172a]">
            Trade Sheet ({metrics.totalTrades} Trades)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#e5e7eb] bg-[#f8fafc] text-xs font-bold text-[#1e293b]">
                <th className="py-2.5 pl-4 pr-2">Trade</th>
                <th className="px-2 py-2.5">Start</th>
                <th className="px-2 py-2.5 text-center whitespace-nowrap">✓ Win</th>
                <th className="px-2 py-2.5 text-center whitespace-nowrap">✗ Loss</th>
                <th className="hidden px-2 py-2.5 text-right sm:table-cell">End</th>
                <th className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                  TP {settings.tpTargetPct}%
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f5]">
              {metrics.rows.map((row) => (
                <TradeSheetRow
                  key={row.trade.id}
                  row={row}
                  primary={primary}
                  secondary={secondary}
                  rate={rate}
                  onToggleTrade={onToggleTrade}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* Reset Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#e5e7eb] px-4 py-3.5">
          <button
            type="button"
            onClick={onResetTicks}
            className="min-h-[40px] rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-4 py-2 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#e8ecf2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2654d5] cursor-pointer"
          >
            Reset ticks
          </button>
          <button
            type="button"
            onClick={onResetAll}
            className="min-h-[40px] rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-4 py-2 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#e8ecf2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2654d5] cursor-pointer"
          >
            Reset all
          </button>
        </div>

        {/* Backup / Restore Collapsible */}
        <div className="border-t border-[#e5e7eb] px-4 py-3">
          <button
            type="button"
            aria-expanded={backupOpen}
            onClick={() => setBackupOpen((prev) => !prev)}
            className="flex w-full items-center gap-1.5 py-1 text-left text-xs font-bold text-[#0f172a] hover:text-[#2654d5] cursor-pointer"
          >
            {backupOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Backup / restore</span>
          </button>

          {backupOpen && (
            <div className="mt-3 space-y-2.5 rounded-xl bg-[#f8fafc] p-3 border border-[#e2e8f0]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onExportBackup}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#cfd5df] bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] transition-colors hover:bg-[#eef1f6] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#2654d5]" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#cfd5df] bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] transition-colors hover:bg-[#eef1f6] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[#2654d5]" aria-hidden="true" />
                  <span>Import JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#cfd5df] bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] transition-colors hover:bg-[#eef1f6] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 text-[#2654d5]" aria-hidden="true" />
                  <span>Copy JSON</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
              {backupMsg && (
                <p className="text-xs font-medium text-[#008f4c]">{backupMsg}</p>
              )}
              <p className="text-[11px] leading-relaxed text-[#64748b]">
                Export saves all accounts, settings, ticks, and logic &amp; mistake notes to a
                JSON file. Import restores a previously saved backup.
              </p>
            </div>
          )}

          <p className="mt-2.5 text-[11px] leading-relaxed text-[#64748b]">
            TP = target amount on that trade&apos;s capital (display only); end uses the
            profit/loss % boxes for both wins and losses. Untick = pending (grey end balance is
            projected as a win). Each trade&apos;s end balance becomes the next trade&apos;s start.
          </p>
        </div>
      </section>
    </div>
  );
});
