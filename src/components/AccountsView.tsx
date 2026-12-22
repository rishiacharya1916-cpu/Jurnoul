import { memo, useMemo, useState } from 'react';
import type { TradingAccount } from '../types/journal';
import { calculateAccountMetrics, formatCurrencyValue } from '../utils/journalMath';

interface AccountsViewProps {
  accounts: TradingAccount[];
  activeAccountId: string;
  onAddAccount: (name: string) => void;
  onOpenAccount: (accountId: string) => void;
  onOpenAccountLogic: (accountId: string) => void;
  onRequestRename: (account: TradingAccount) => void;
  onRequestDelete: (account: TradingAccount) => void;
}

export const AccountsView = memo(function AccountsView({
  accounts,
  activeAccountId,
  onAddAccount,
  onOpenAccount,
  onOpenAccountLogic,
  onRequestRename,
  onRequestDelete,
}: AccountsViewProps) {
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const accountSummaries = useMemo(
    () =>
      accounts.map((account) => ({
        account,
        metrics: calculateAccountMetrics(account),
      })),
    [accounts]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Please enter an account name.');
      return;
    }
    onAddAccount(trimmed);
    setNewName('');
    setError('');
  };

  return (
    <div className="space-y-4">
      {/* Add New Trading Account */}
      <section
        aria-labelledby="add-account-heading"
        className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white"
      >
        <div className="border-b border-[#e5e7eb] px-4 py-3">
          <h2 id="add-account-heading" className="text-sm font-bold text-[#0f172a]">
            Add New Trading Account
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-4">
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              aria-label="New account name"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Account name (e.g. Live, Prop, Crypto)"
              className="h-11 min-w-0 flex-1 rounded-xl border border-[#cfd5df] bg-[#f4f5f8] px-3.5 text-sm font-medium text-[#0f172a] placeholder:text-[#64748b] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15"
            />
            <button
              type="submit"
              className="h-11 shrink-0 whitespace-nowrap rounded-xl border border-[#cfd5df] bg-[#f8fafc] px-4 text-sm font-bold text-[#0f172a] transition-colors hover:bg-[#ebeff5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2654d5] cursor-pointer"
            >
              Add account
            </button>
          </div>
          {error && <p className="mt-2 text-xs font-medium text-[#c22333]">{error}</p>}
        </form>
      </section>

      {/* All Trading Journals */}
      <section
        aria-labelledby="all-journals-heading"
        className="overflow-hidden rounded-xl border border-[#d8dce3] bg-white"
      >
        <div className="border-b border-[#e5e7eb] px-4 py-3">
          <h2 id="all-journals-heading" className="text-sm font-bold text-[#0f172a]">
            All Trading Journals ({accounts.length})
          </h2>
        </div>

        <div className="divide-y divide-[#e5e7eb]">
          {accountSummaries.map(({ account, metrics }) => {
            const isActive = account.id === activeAccountId;
            const primary = account.settings.displayCurrency;
            const rate = account.settings.usdtInrRate;
            const netPlColor = metrics.netPlInr < -0.0001 ? 'text-[#c22333]' : 'text-[#008f4c]';

            return (
              <div key={account.id} className="p-4">
                <div className="text-sm font-extrabold text-[#0f172a]">{account.name}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold tabular-nums">
                  <span className="text-[#475569]">
                    {formatCurrencyValue(metrics.currentBalanceInr, primary, rate)}
                  </span>
                  <span className={netPlColor}>
                    {formatCurrencyValue(metrics.netPlInr, primary, rate, { signed: true })}
                  </span>
                  <span className="text-[#475569]">
                    {metrics.wins}W/{metrics.losses}L
                  </span>
                  <span className="text-[#94a3b8]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#475569]">{metrics.totalTrades} trades</span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenAccount(account.id)}
                    aria-label={isActive ? `${account.name} is active` : `Open ${account.name}`}
                    className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#2654d5] text-white hover:bg-[#1f46b3]'
                        : 'border border-[#d8dce3] bg-[#f4f5f8] text-[#0f172a] hover:bg-[#e7ebf2]'
                    }`}
                  >
                    {isActive ? 'Active' : 'Open'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAccountLogic(account.id)}
                    aria-label={`View logic and mistakes for ${account.name}`}
                    className="min-h-[38px] rounded-lg border border-[#d8dce3] bg-[#f4f5f8] px-3.5 py-1.5 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#e7ebf2] whitespace-nowrap cursor-pointer"
                  >
                    Logic
                  </button>

                  <button
                    type="button"
                    onClick={() => onRequestRename(account)}
                    aria-label={`Rename ${account.name}`}
                    className="min-h-[38px] rounded-lg border border-[#d8dce3] bg-[#f4f5f8] px-3.5 py-1.5 text-xs font-bold text-[#0f172a] transition-colors hover:bg-[#e7ebf2] whitespace-nowrap cursor-pointer"
                  >
                    Rename
                  </button>

                  <button
                    type="button"
                    disabled={accounts.length <= 1}
                    onClick={() => onRequestDelete(account)}
                    aria-label={`Delete ${account.name}`}
                    className="min-h-[38px] rounded-lg border border-[#ecc4c8] bg-[#fef2f2]/40 px-3.5 py-1.5 text-xs font-bold text-[#c22333] transition-colors hover:bg-[#fef2f2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
});
