import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { JournalState, TradeEntry, TradingAccount } from '../types/journal';
import {
  clampTradeCount,
  DEFAULT_SETTINGS,
  sanitizeRate,
  syncTradesLength,
} from '../utils/journalMath';
import { db, handleFirestoreError, OperationType } from './firebase';

const MAX_ACCOUNTS = 50;
const MAX_NAME_LEN = 80;
const MAX_NOTE_LEN = 2000;
const MAX_TRADES = 500;
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : fallback;
}

function sanitizeAccountPayload(account: TradingAccount, uid: string) {
  const safeName = (account.name.trim() || 'ACCOUNT').slice(0, MAX_NAME_LEN);
  const safeTradeCount = Math.min(MAX_TRADES, clampTradeCount(account.settings.tradeCount));
  const syncedTrades = syncTradesLength(account.trades, safeTradeCount).slice(0, MAX_TRADES);

  const safeTrades: TradeEntry[] = syncedTrades.map((t, idx) => ({
    id: sanitizeId(t.id, `t_${idx + 1}`),
    status: t.status === 'win' || t.status === 'loss' ? t.status : 'pending',
    logic: String(t.logic ?? '').slice(0, MAX_NOTE_LEN),
    mistake: String(t.mistake ?? '').slice(0, MAX_NOTE_LEN),
  }));

  const settings = {
    startingCapital: Math.min(
      1_000_000_000_000,
      Math.max(0, Number.isFinite(account.settings.startingCapital) ? account.settings.startingCapital : DEFAULT_SETTINGS.startingCapital)
    ),
    capitalCurrency: account.settings.capitalCurrency === 'USDT' ? 'USDT' : 'INR',
    tradeCount: safeTrades.length,
    profitPerWinPct: Math.min(
      10_000,
      Math.max(0, Number.isFinite(account.settings.profitPerWinPct) ? account.settings.profitPerWinPct : DEFAULT_SETTINGS.profitPerWinPct)
    ),
    lossPerFailPct: Math.min(
      100,
      Math.max(0, Number.isFinite(account.settings.lossPerFailPct) ? account.settings.lossPerFailPct : DEFAULT_SETTINGS.lossPerFailPct)
    ),
    tpTargetPct: Math.min(
      10_000,
      Math.max(0, Number.isFinite(account.settings.tpTargetPct) ? account.settings.tpTargetPct : DEFAULT_SETTINGS.tpTargetPct)
    ),
    displayCurrency: account.settings.displayCurrency === 'USDT' ? 'USDT' : 'INR',
    usdtInrRate: Math.min(1_000_000, sanitizeRate(account.settings.usdtInrRate)),
    autoUpdateRate: Boolean(account.settings.autoUpdateRate),
  } as const;

  return {
    ownerId: uid,
    name: safeName,
    settings,
    trades: safeTrades,
  };
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface LoadedCloudJournal {
  state: JournalState | null;
  knownAccountIds: Set<string>;
  hasPreferencesDoc: boolean;
}

export async function loadCloudJournal(uid: string): Promise<LoadedCloudJournal> {
  const journalsPath = `users/${uid}/journals`;
  const prefsPath = `users/${uid}/meta/preferences`;
  const knownAccountIds = new Set<string>();

  try {
    const q = query(
      collection(db, journalsPath),
      where('ownerId', '==', uid),
      limit(MAX_ACCOUNTS)
    );
    const snap = await getDocs(q);

    if (snap.empty) {
      return {
        state: null,
        knownAccountIds,
        hasPreferencesDoc: false,
      };
    }

    const accounts: TradingAccount[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      knownAccountIds.add(docSnap.id);
      const s = (data.settings ?? DEFAULT_SETTINGS) as TradingAccount['settings'];
      const rawTrades = Array.isArray(data.trades) ? (data.trades as TradeEntry[]) : [];
      const tradeCount = Math.min(MAX_TRADES, clampTradeCount(Number(s.tradeCount ?? rawTrades.length ?? 15)));

      accounts.push({
        id: docSnap.id,
        name: typeof data.name === 'string' && data.name.trim() ? data.name : 'ACCOUNT',
        settings: {
          startingCapital: Number.isFinite(Number(s.startingCapital)) ? Number(s.startingCapital) : DEFAULT_SETTINGS.startingCapital,
          capitalCurrency: s.capitalCurrency === 'USDT' ? 'USDT' : 'INR',
          tradeCount,
          profitPerWinPct: Number.isFinite(Number(s.profitPerWinPct)) ? Number(s.profitPerWinPct) : DEFAULT_SETTINGS.profitPerWinPct,
          lossPerFailPct: Number.isFinite(Number(s.lossPerFailPct)) ? Number(s.lossPerFailPct) : DEFAULT_SETTINGS.lossPerFailPct,
          tpTargetPct: Number.isFinite(Number(s.tpTargetPct)) ? Number(s.tpTargetPct) : DEFAULT_SETTINGS.tpTargetPct,
          displayCurrency: s.displayCurrency === 'USDT' ? 'USDT' : 'INR',
          usdtInrRate: sanitizeRate(Number(s.usdtInrRate ?? DEFAULT_SETTINGS.usdtInrRate)),
          autoUpdateRate: typeof s.autoUpdateRate === 'boolean' ? s.autoUpdateRate : true,
        },
        trades: syncTradesLength(rawTrades, tradeCount),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      });
    });

    // Sort deterministically by creation time then name
    accounts.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

    let activeAccountId = accounts[0].id;
    let hasPreferencesDoc = false;
    try {
      const prefSnap = await getDoc(doc(db, prefsPath));
      if (prefSnap.exists()) {
        hasPreferencesDoc = true;
        const prefId = prefSnap.data().activeAccountId;
        if (typeof prefId === 'string' && accounts.some((a) => a.id === prefId)) {
          activeAccountId = prefId;
        }
      }
    } catch (prefErr) {
      handleFirestoreError(prefErr, OperationType.GET, prefsPath);
    }

    return {
      state: {
        version: 1,
        activeAccountId,
        accounts,
      },
      knownAccountIds,
      hasPreferencesDoc,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, journalsPath);
  }
}

export async function saveCloudAccount(
  uid: string,
  account: TradingAccount,
  isExisting: boolean
): Promise<void> {
  const safeAccId = sanitizeId(account.id, 'acc_1');
  const docPath = `users/${uid}/journals/${safeAccId}`;
  const payload = sanitizeAccountPayload(account, uid);

  try {
    if (isExisting) {
      await updateDoc(doc(db, docPath), {
        name: payload.name,
        settings: payload.settings,
        trades: payload.trades,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, docPath), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      docPath
    );
  }
}

export async function deleteCloudAccount(uid: string, accountId: string): Promise<void> {
  const safeAccId = sanitizeId(accountId, 'acc_1');
  const docPath = `users/${uid}/journals/${safeAccId}`;
  try {
    await deleteDoc(doc(db, docPath));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function saveCloudPreferences(
  uid: string,
  activeAccountId: string,
  isExisting: boolean
): Promise<void> {
  const prefsPath = `users/${uid}/meta/preferences`;
  const safeId = sanitizeId(activeAccountId, 'acc_1');
  try {
    if (isExisting) {
      await updateDoc(doc(db, prefsPath), {
        activeAccountId: safeId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, prefsPath), {
        ownerId: uid,
        activeAccountId: safeId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      prefsPath
    );
  }
}
