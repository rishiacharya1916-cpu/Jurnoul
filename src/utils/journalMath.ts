import type {
  AccountMetrics,
  AccountSettings,
  CalculatedTradeRow,
  Currency,
  JournalState,
  TradeEntry,
  TradeStatus,
  TradingAccount,
} from '../types/journal';

export const DEFAULT_USDT_INR_RATE = 92.38;

export const DEFAULT_SETTINGS: AccountSettings = {
  startingCapital: 400,
  capitalCurrency: 'INR',
  tradeCount: 15,
  profitPerWinPct: 11,
  lossPerFailPct: 11,
  tpTargetPct: 15,
  displayCurrency: 'INR',
  usdtInrRate: DEFAULT_USDT_INR_RATE,
  autoUpdateRate: true,
};

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function createEmptyTrade(id?: string): TradeEntry {
  return {
    id: id ?? createId('tr'),
    status: 'pending',
    logic: '',
    mistake: '',
  };
}

export function syncTradesLength(trades: TradeEntry[], desiredCount: number): TradeEntry[] {
  const safeCount = clampTradeCount(desiredCount);
  if (trades.length === safeCount) {
    return trades;
  }
  if (trades.length > safeCount) {
    return trades.slice(0, safeCount);
  }
  const extra = Array.from({ length: safeCount - trades.length }, (_, idx) =>
    createEmptyTrade(`tr_gen_${trades.length + idx + 1}_${Math.random().toString(36).slice(2, 6)}`)
  );
  return [...trades, ...extra];
}

export function clampTradeCount(count: number): number {
  if (!Number.isFinite(count)) return 1;
  return Math.min(500, Math.max(1, Math.round(count)));
}

export function sanitizeRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return DEFAULT_USDT_INR_RATE;
  return rate;
}

export function createDefaultAccount(
  name: string,
  overrides?: Partial<AccountSettings> & { id?: string }
): TradingAccount {
  const now = new Date().toISOString();
  const { id, ...settingsOverrides } = overrides ?? {};
  const settings: AccountSettings = {
    ...DEFAULT_SETTINGS,
    ...settingsOverrides,
  };
  settings.tradeCount = clampTradeCount(settings.tradeCount);
  settings.usdtInrRate = sanitizeRate(settings.usdtInrRate);
  const accId = id ?? createId('acc');
  return {
    id: accId,
    name: name.trim() || 'NEW ACCOUNT',
    settings,
    trades: Array.from({ length: settings.tradeCount }, (_, i) =>
      createEmptyTrade(`${accId}_t${i + 1}`)
    ),
    createdAt: now,
    updatedAt: now,
  };
}

export function createInitialState(): JournalState {
  const account1 = createDefaultAccount('ACCOUNT 1', {
    id: 'acc_1',
    startingCapital: 400,
    capitalCurrency: 'INR',
    tradeCount: 15,
    profitPerWinPct: 11,
    lossPerFailPct: 11,
    tpTargetPct: 15,
    displayCurrency: 'INR',
    usdtInrRate: DEFAULT_USDT_INR_RATE,
    autoUpdateRate: true,
  });

  const account2 = createDefaultAccount('ACCOUNT 2', {
    id: 'acc_2',
    startingCapital: 390.77,
    capitalCurrency: 'INR',
    tradeCount: 40,
    profitPerWinPct: 11,
    lossPerFailPct: 11,
    tpTargetPct: 15,
    displayCurrency: 'INR',
    usdtInrRate: DEFAULT_USDT_INR_RATE,
    autoUpdateRate: true,
  });

  return {
    version: 1,
    activeAccountId: account1.id,
    accounts: [account1, account2],
  };
}

export function toInr(amount: number, currency: Currency, usdtInrRate: number): number {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const safeRate = sanitizeRate(usdtInrRate);
  return currency === 'USDT' ? safeAmount * safeRate : safeAmount;
}

export function convertFromInr(
  amountInr: number,
  targetCurrency: Currency,
  usdtInrRate: number
): number {
  const safeRate = sanitizeRate(usdtInrRate);
  return targetCurrency === 'USDT' ? amountInr / safeRate : amountInr;
}

export function formatCurrencyValue(
  amountInr: number,
  currency: Currency,
  usdtInrRate: number,
  options?: { signed?: boolean; approx?: boolean }
): string {
  const value = convertFromInr(amountInr, currency, usdtInrRate);
  const absValue = Math.abs(value);
  const sign = options?.signed
    ? value < -0.0001
      ? '-'
      : '+'
    : value < -0.0001
      ? '-'
      : '';
  const prefix = options?.approx ? '≈ ' : '';

  if (currency === 'INR') {
    const formatted = absValue.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${prefix}${sign}₹${formatted}`;
  }

  const formatted = absValue.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}${sign}${formatted} USDT`;
}

export function calculateAccountMetrics(account: TradingAccount): AccountMetrics {
  const { settings } = account;
  const trades = syncTradesLength(account.trades, settings.tradeCount);
  const safeRate = sanitizeRate(settings.usdtInrRate);
  const startingCapitalInr = toInr(settings.startingCapital, settings.capitalCurrency, safeRate);
  const winFactor = 1 + (Number.isFinite(settings.profitPerWinPct) ? settings.profitPerWinPct : 0) / 100;
  const lossFactor = Math.max(
    0,
    1 - (Number.isFinite(settings.lossPerFailPct) ? settings.lossPerFailPct : 0) / 100
  );
  const tpFraction = (Number.isFinite(settings.tpTargetPct) ? settings.tpTargetPct : 0) / 100;

  let runningBalance = startingCapitalInr;
  let actualBalance = startingCapitalInr;
  let wins = 0;
  let losses = 0;

  const rows: CalculatedTradeRow[] = trades.map((trade, i) => {
    const startInr = runningBalance;
    const tpInr = startInr * tpFraction;
    let endInr: number;
    let isProjected = false;

    if (trade.status === 'win') {
      endInr = startInr * winFactor;
      actualBalance *= winFactor;
      wins += 1;
    } else if (trade.status === 'loss') {
      endInr = startInr * lossFactor;
      actualBalance *= lossFactor;
      losses += 1;
    } else {
      endInr = startInr * winFactor;
      isProjected = true;
    }

    runningBalance = endInr;
    return {
      index: i + 1,
      trade,
      startInr,
      tpInr,
      endInr,
      isProjected,
    };
  });

  const tradesDone = wins + losses;
  const netPlInr = actualBalance - startingCapitalInr;
  const netPlPct = startingCapitalInr > 0 ? (netPlInr / startingCapitalInr) * 100 : 0;
  const winRatePct = tradesDone > 0 ? (wins / tradesDone) * 100 : null;
  const projectedFinalInr = rows.length > 0 ? rows[rows.length - 1].endInr : startingCapitalInr;

  return {
    startingCapitalInr,
    currentBalanceInr: actualBalance,
    netPlInr,
    netPlPct,
    projectedFinalInr,
    wins,
    losses,
    tradesDone,
    totalTrades: trades.length,
    winRatePct,
    rows,
  };
}

export function toggleTradeStatus(
  trades: TradeEntry[],
  tradeId: string,
  clickedStatus: Exclude<TradeStatus, 'pending'>
): TradeEntry[] {
  return trades.map((trade) => {
    if (trade.id !== tradeId) return trade;
    return {
      ...trade,
      status: trade.status === clickedStatus ? 'pending' : clickedStatus,
    };
  });
}

export function resetTrades(trades: TradeEntry[]): TradeEntry[] {
  return trades.map((trade) => ({
    ...trade,
    status: 'pending',
    logic: '',
    mistake: '',
  }));
}

export function resetTradeNotes(trades: TradeEntry[]): TradeEntry[] {
  return trades.map((trade) => ({
    ...trade,
    logic: '',
    mistake: '',
  }));
}

export function validateBackupState(raw: unknown): JournalState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (!Array.isArray(candidate.accounts) || candidate.accounts.length === 0) {
    return null;
  }

  const accounts: TradingAccount[] = [];
  for (const item of candidate.accounts) {
    if (!item || typeof item !== 'object') return null;
    const acc = item as Record<string, unknown>;
    if (typeof acc.id !== 'string' || typeof acc.name !== 'string') return null;
    if (!acc.settings || typeof acc.settings !== 'object') return null;
    const s = acc.settings as Record<string, unknown>;

    const capitalCurrency: Currency = s.capitalCurrency === 'USDT' ? 'USDT' : 'INR';
    const displayCurrency: Currency = s.displayCurrency === 'USDT' ? 'USDT' : 'INR';
    const tradeCount = clampTradeCount(Number(s.tradeCount ?? 15));
    const settings: AccountSettings = {
      startingCapital:
        Number.isFinite(Number(s.startingCapital)) && Number(s.startingCapital) >= 0
          ? Number(s.startingCapital)
          : DEFAULT_SETTINGS.startingCapital,
      capitalCurrency,
      tradeCount,
      profitPerWinPct: Number.isFinite(Number(s.profitPerWinPct))
        ? Number(s.profitPerWinPct)
        : DEFAULT_SETTINGS.profitPerWinPct,
      lossPerFailPct: Number.isFinite(Number(s.lossPerFailPct))
        ? Number(s.lossPerFailPct)
        : DEFAULT_SETTINGS.lossPerFailPct,
      tpTargetPct: Number.isFinite(Number(s.tpTargetPct))
        ? Number(s.tpTargetPct)
        : DEFAULT_SETTINGS.tpTargetPct,
      displayCurrency,
      usdtInrRate: sanitizeRate(Number(s.usdtInrRate ?? DEFAULT_USDT_INR_RATE)),
      autoUpdateRate: typeof s.autoUpdateRate === 'boolean' ? s.autoUpdateRate : true,
    };

    const rawTrades = Array.isArray(acc.trades) ? acc.trades : [];
    const normalizedTrades: TradeEntry[] = rawTrades.map((t, idx) => {
      const tr = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
      const status: TradeStatus =
        tr.status === 'win' || tr.status === 'loss' ? tr.status : 'pending';
      return {
        id: typeof tr.id === 'string' ? tr.id : `${acc.id}_t${idx + 1}`,
        status,
        logic: typeof tr.logic === 'string' ? tr.logic : '',
        mistake: typeof tr.mistake === 'string' ? tr.mistake : '',
      };
    });

    accounts.push({
      id: acc.id,
      name: acc.name.trim() || `ACCOUNT ${accounts.length + 1}`,
      settings,
      trades: syncTradesLength(normalizedTrades, tradeCount),
      createdAt: typeof acc.createdAt === 'string' ? acc.createdAt : new Date().toISOString(),
      updatedAt: typeof acc.updatedAt === 'string' ? acc.updatedAt : new Date().toISOString(),
    });
  }

  const activeAccountId =
    typeof candidate.activeAccountId === 'string' &&
    accounts.some((a) => a.id === candidate.activeAccountId)
      ? candidate.activeAccountId
      : accounts[0].id;

  return {
    version: 1,
    activeAccountId,
    accounts,
    lastRateUpdatedAt:
      typeof candidate.lastRateUpdatedAt === 'string' ? candidate.lastRateUpdatedAt : undefined,
  };
}
