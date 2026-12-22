export type Currency = 'INR' | 'USDT';

export type TradeStatus = 'pending' | 'win' | 'loss';

export type ActiveTab = 'planner' | 'logic' | 'accounts';

export interface TradeEntry {
  id: string;
  status: TradeStatus;
  logic: string;
  mistake: string;
}

export interface AccountSettings {
  startingCapital: number;
  capitalCurrency: Currency;
  tradeCount: number;
  profitPerWinPct: number;
  lossPerFailPct: number;
  tpTargetPct: number;
  displayCurrency: Currency;
  usdtInrRate: number;
  autoUpdateRate: boolean;
}

export interface TradingAccount {
  id: string;
  name: string;
  settings: AccountSettings;
  trades: TradeEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface JournalState {
  version: 1;
  activeAccountId: string;
  accounts: TradingAccount[];
  lastRateUpdatedAt?: string;
}

export interface CalculatedTradeRow {
  index: number; // 1-based
  trade: TradeEntry;
  startInr: number;
  tpInr: number;
  endInr: number;
  isProjected: boolean;
}

export interface AccountMetrics {
  startingCapitalInr: number;
  currentBalanceInr: number;
  netPlInr: number;
  netPlPct: number;
  projectedFinalInr: number;
  wins: number;
  losses: number;
  tradesDone: number;
  totalTrades: number;
  winRatePct: number | null;
  rows: CalculatedTradeRow[];
}
