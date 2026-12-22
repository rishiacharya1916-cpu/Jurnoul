import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Cloud, CloudOff, LogOut, RotateCcw } from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountSettings,
  ActiveTab,
  JournalState,
  TradeEntry,
  TradeStatus,
  TradingAccount,
} from './types/journal';
import {
  DEFAULT_SETTINGS,
  calculateAccountMetrics,
  createDefaultAccount,
  resetTradeNotes,
  resetTrades,
  syncTradesLength,
  toggleTradeStatus,
  validateBackupState,
} from './utils/journalMath';
import {
  downloadBackupFile,
  hasCloudSessionHint,
  loadJournalState,
  loadPendingSync,
  saveJournalState,
  savePendingSync,
  setCloudSessionHint,
} from './utils/storage';
import { PlannerView } from './components/PlannerView';
import { LogicMistakesView } from './components/LogicMistakesView';
import { AccountsView } from './components/AccountsView';
import { ConfirmModal, RenameModal } from './components/ConfirmModal';
import { OfflineIndicator } from './components/OfflineIndicator';

type CloudModules = {
  authMod: typeof import('firebase/auth');
  firebaseMod: typeof import('./lib/firebase');
  journalCloudMod: typeof import('./lib/journalCloud');
};

let cloudModulesPromise: Promise<CloudModules> | null = null;
function loadCloudModules(): Promise<CloudModules> {
  if (!cloudModulesPromise) {
    cloudModulesPromise = Promise.all([
      import('firebase/auth'),
      import('./lib/firebase'),
      import('./lib/journalCloud'),
    ]).then(([authMod, firebaseMod, journalCloudMod]) => ({
      authMod,
      firebaseMod,
      journalCloudMod,
    }));
  }
  return cloudModulesPromise;
}

interface ToastState {
  message: string;
  undo?: () => void;
}

type SyncStatus = 'local' | 'loading' | 'saving' | 'synced' | 'error';

export default function App() {
  const [state, setState] = useState<JournalState>(() => loadJournalState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('planner');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isRefreshingRate, setIsRefreshingRate] = useState(false);
  const [rateMeta, setRateMeta] = useState<{ source: string; updatedAt: string } | null>(null);

  // Firebase Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const cloudTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef<JournalState>(state);
  const knownCloudAccountIdsRef = useRef<Set<string>>(new Set());
  const hasCloudPrefsDocRef = useRef(false);
  const initialPending = useRef(loadPendingSync());
  const dirtyAccountIdsRef = useRef<Set<string>>(new Set(initialPending.current.accountIds));
  const dirtyPrefsRef = useRef(initialPending.current.prefs);
  const isHydratingFromCloudRef = useRef(false);
  const cloudLoadedUidRef = useRef<string | null>(null);
  const cloudUnsubscribeRef = useRef<(() => void) | null>(null);
  const [cloudActivated, setCloudActivated] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine && hasCloudSessionHint()
  );

  latestStateRef.current = state;

  // Modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });
  const [renameTarget, setRenameTarget] = useState<TradingAccount | null>(null);

  const showToast = useCallback((message: string, undo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, undo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const persistDirtyQueue = useCallback(() => {
    savePendingSync({
      accountIds: Array.from(dirtyAccountIdsRef.current),
      prefs: dirtyPrefsRef.current,
    });
  }, []);

  // Flush dirty accounts & preferences to Firestore (lazy-loaded)
  const flushCloudChanges = useCallback(
    async (uid: string) => {
      if (isHydratingFromCloudRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        persistDirtyQueue();
        return;
      }
      const accountIds = Array.from(dirtyAccountIdsRef.current);
      const shouldSavePrefs = dirtyPrefsRef.current;
      if (accountIds.length === 0 && !shouldSavePrefs) return;

      dirtyAccountIdsRef.current.clear();
      dirtyPrefsRef.current = false;
      persistDirtyQueue();
      setSyncStatus('saving');

      try {
        const { journalCloudMod } = await loadCloudModules();
        const current = latestStateRef.current;
        for (const accId of accountIds) {
          const account = current.accounts.find((a) => a.id === accId);
          if (!account) {
            if (knownCloudAccountIdsRef.current.has(accId)) {
              await journalCloudMod.deleteCloudAccount(uid, accId);
              knownCloudAccountIdsRef.current.delete(accId);
            }
            continue;
          }
          const exists = knownCloudAccountIdsRef.current.has(accId);
          await journalCloudMod.saveCloudAccount(uid, account, exists);
          knownCloudAccountIdsRef.current.add(accId);
        }

        if (shouldSavePrefs && current.activeAccountId) {
          await journalCloudMod.saveCloudPreferences(
            uid,
            current.activeAccountId,
            hasCloudPrefsDocRef.current
          );
          hasCloudPrefsDocRef.current = true;
        }

        setSyncStatus('synced');
      } catch {
        // Re-mark dirty so next change or reconnect retries cleanly
        accountIds.forEach((id) => dirtyAccountIdsRef.current.add(id));
        if (shouldSavePrefs) dirtyPrefsRef.current = true;
        persistDirtyQueue();
        setSyncStatus('error');
      }
    },
    [persistDirtyQueue]
  );

  const scheduleCloudSave = useCallback(
    (uid: string) => {
      if (isHydratingFromCloudRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        persistDirtyQueue();
        return;
      }
      if (cloudTimerRef.current) {
        window.clearTimeout(cloudTimerRef.current);
      }
      setSyncStatus('saving');
      cloudTimerRef.current = window.setTimeout(() => {
        cloudTimerRef.current = null;
        void flushCloudChanges(uid);
      }, 1200);
    },
    [flushCloudChanges, persistDirtyQueue]
  );

  // Lazy-subscribe to Firebase auth only when cloud sync is requested or user previously signed in
  useEffect(() => {
    if (!cloudActivated) {
      setAuthReady(true);
      return;
    }
    let cancelled = false;
    void loadCloudModules()
      .then(({ authMod, firebaseMod }) => {
        if (cancelled) return;
        cloudUnsubscribeRef.current?.();
        cloudUnsubscribeRef.current = authMod.onAuthStateChanged(firebaseMod.auth, (nextUser) => {
          setUser(nextUser);
          setAuthReady(true);
          if (nextUser) {
            setCloudSessionHint(true);
          } else {
            setCloudSessionHint(false);
            cloudLoadedUidRef.current = null;
            knownCloudAccountIdsRef.current.clear();
            hasCloudPrefsDocRef.current = false;
            setSyncStatus('local');
          }
        });
      })
      .catch(() => {
        if (!cancelled) {
          setAuthReady(true);
          setSyncStatus('local');
        }
      });

    return () => {
      cancelled = true;
      cloudUnsubscribeRef.current?.();
      cloudUnsubscribeRef.current = null;
    };
  }, [cloudActivated]);

  // Activate cloud session & flush pending offline edits automatically when back online
  useEffect(() => {
    const handleOnline = () => {
      if (hasCloudSessionHint()) {
        setCloudActivated(true);
      }
      if (user && (dirtyAccountIdsRef.current.size > 0 || dirtyPrefsRef.current)) {
        void flushCloudChanges(user.uid);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [user, flushCloudChanges]);

  // Load cloud journals once after sign-in (merge pending offline edits instead of overwriting them)
  useEffect(() => {
    if (!authReady || !user) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (cloudLoadedUidRef.current === user.uid) return;
    cloudLoadedUidRef.current = user.uid;

    let cancelled = false;
    const hydrate = async () => {
      setSyncStatus('loading');
      try {
        const { journalCloudMod } = await loadCloudModules();
        const result = await journalCloudMod.loadCloudJournal(user.uid);
        if (cancelled) return;

        knownCloudAccountIdsRef.current = result.knownAccountIds;
        hasCloudPrefsDocRef.current = result.hasPreferencesDoc;

        const hasOfflineEdits =
          dirtyAccountIdsRef.current.size > 0 || dirtyPrefsRef.current;

        if (hasOfflineEdits) {
          // Preserve edits made offline and push them to cloud right away
          await flushCloudChanges(user.uid);
          setSyncStatus('synced');
          showToast('Offline changes synced to cloud.');
        } else if (result.state && result.state.accounts.length > 0) {
          isHydratingFromCloudRef.current = true;
          setState(result.state);
          saveJournalState(result.state);
          window.setTimeout(() => {
            isHydratingFromCloudRef.current = false;
          }, 0);
          setSyncStatus('synced');
        } else {
          // First sign-in: seed cloud with the user's current local accounts so nothing is lost
          const local = latestStateRef.current;
          for (const acc of local.accounts) {
            await journalCloudMod.saveCloudAccount(user.uid, acc, false);
            knownCloudAccountIdsRef.current.add(acc.id);
          }
          await journalCloudMod.saveCloudPreferences(user.uid, local.activeAccountId, false);
          hasCloudPrefsDocRef.current = true;
          setSyncStatus('synced');
          showToast('Journal backed up to cloud.');
        }
      } catch {
        if (!cancelled) {
          setSyncStatus('error');
          showToast('Cloud sync failed. Changes are still saved locally.');
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, flushCloudChanges, showToast]);

  // Debounced localStorage writes prevent synchronous JSON serialization stutter
  useEffect(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveJournalState(state);
      saveTimerRef.current = null;
    }, 250);
  }, [state]);

  // Flush pending local & cloud writes on exit / tab switch
  useEffect(() => {
    const flush = () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      saveJournalState(latestStateRef.current);

      if (user && (dirtyAccountIdsRef.current.size > 0 || dirtyPrefsRef.current)) {
        if (cloudTimerRef.current) {
          window.clearTimeout(cloudTimerRef.current);
          cloudTimerRef.current = null;
        }
        void flushCloudChanges(user.uid);
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [user, flushCloudChanges]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    };
  }, []);

  const markAccountsDirty = useCallback(
    (accountIds: string[], markPrefs = false) => {
      if (isHydratingFromCloudRef.current) return;
      accountIds.forEach((id) => dirtyAccountIdsRef.current.add(id));
      if (markPrefs) dirtyPrefsRef.current = true;
      if (user || hasCloudSessionHint()) {
        persistDirtyQueue();
      }
      if (user) {
        scheduleCloudSave(user.uid);
      }
    },
    [user, scheduleCloudSave, persistDirtyQueue]
  );

  const activeAccount = useMemo(() => {
    return (
      state.accounts.find((a) => a.id === state.activeAccountId) ?? state.accounts[0]
    );
  }, [state.accounts, state.activeAccountId]);

  const activeMetrics = useMemo(() => calculateAccountMetrics(activeAccount), [activeAccount]);

  // Reliable live USDT/INR rate fetcher using Express /api/usdt-inr proxy
  const fetchLiveRate = useCallback(
    async (manual = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) {
          showToast('You are offline. Using saved USDT/INR rate.');
        }
        return;
      }
      setIsRefreshingRate(true);
      try {
        const res = await fetch('/api/usdt-inr', { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          rate?: number;
          source?: string;
          updatedAt?: string;
        };
        const liveRate = Number(data?.rate);
        if (!Number.isFinite(liveRate) || liveRate <= 1) {
          throw new Error('Invalid rate');
        }
        const rounded = Math.round(liveRate * 100) / 100;
        const updatedAt = data.updatedAt ?? new Date().toISOString();
        setRateMeta({ source: data.source ?? 'Live', updatedAt });

        let changedAccountId: string | null = null;
        setState((prev) => {
          const current = prev.accounts.find((a) => a.id === prev.activeAccountId);
          if (!current) return prev;
          if (current.settings.usdtInrRate === rounded && prev.lastRateUpdatedAt) {
            return prev;
          }
          changedAccountId = current.id;
          return {
            ...prev,
            lastRateUpdatedAt: updatedAt,
            accounts: prev.accounts.map((acc) =>
              acc.id === prev.activeAccountId
                ? {
                    ...acc,
                    settings: { ...acc.settings, usdtInrRate: rounded },
                    updatedAt,
                  }
                : acc
            ),
          };
        });
        if (changedAccountId) {
          markAccountsDirty([changedAccountId]);
        }
        if (manual) {
          showToast(`USDT/INR updated to ₹${rounded.toFixed(2)}.`);
        }
      } catch {
        if (manual) {
          showToast('Could not fetch live USDT/INR rate right now.');
        }
      } finally {
        setIsRefreshingRate(false);
      }
    },
    [markAccountsDirty, showToast]
  );

  // Fetch immediately on mount, every 30s when online, and immediately on reconnect
  useEffect(() => {
    if (!activeAccount.settings.autoUpdateRate) return;
    if (typeof navigator === 'undefined' || navigator.onLine) {
      void fetchLiveRate(false);
    }
    const interval = window.setInterval(() => {
      if (navigator.onLine) {
        void fetchLiveRate(false);
      }
    }, 30000);
    const onOnline = () => void fetchLiveRate(false);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
    };
  }, [activeAccount.id, activeAccount.settings.autoUpdateRate, fetchLiveRate]);

  const handleSignIn = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('Connect to internet to sign in for cloud sync.');
      return;
    }
    try {
      setCloudActivated(true);
      const { authMod, firebaseMod } = await loadCloudModules();
      await authMod.signInWithPopup(firebaseMod.auth, firebaseMod.googleProvider);
      setCloudSessionHint(true);
      setShowAccountMenu(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Sign-in was cancelled or blocked.');
      }
    }
  };

  const handleSignOut = async () => {
    setShowAccountMenu(false);
    if (user && (dirtyAccountIdsRef.current.size > 0 || dirtyPrefsRef.current)) {
      await flushCloudChanges(user.uid);
    }
    const { authMod, firebaseMod } = await loadCloudModules();
    await authMod.signOut(firebaseMod.auth);
    setCloudSessionHint(false);
    dirtyAccountIdsRef.current.clear();
    dirtyPrefsRef.current = false;
    persistDirtyQueue();
    showToast('Signed out. Local copy stays on this device.');
  };

  const updateActiveAccount = useCallback(
    (updater: (acc: TradingAccount) => TradingAccount) => {
      const now = new Date().toISOString();
      const targetId = latestStateRef.current.activeAccountId;
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((acc) =>
          acc.id === prev.activeAccountId ? { ...updater(acc), updatedAt: now } : acc
        ),
      }));
      if (targetId) {
        markAccountsDirty([targetId]);
      }
    },
    [markAccountsDirty]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<AccountSettings>) => {
      updateActiveAccount((acc) => {
        const nextSettings: AccountSettings = { ...acc.settings, ...patch };
        const nextTrades =
          patch.tradeCount !== undefined
            ? syncTradesLength(acc.trades, nextSettings.tradeCount)
            : acc.trades;
        return {
          ...acc,
          settings: nextSettings,
          trades: nextTrades,
        };
      });
    },
    [updateActiveAccount]
  );

  const handleToggleTrade = useCallback(
    (tradeId: string, status: Exclude<TradeStatus, 'pending'>) => {
      updateActiveAccount((acc) => ({
        ...acc,
        trades: toggleTradeStatus(acc.trades, tradeId, status),
      }));
    },
    [updateActiveAccount]
  );

  // Synced reset: clears Planner ticks AND Logic & Mistakes notes together (with Undo!)
  const handleResetTicks = useCallback(() => {
    const previousTrades = latestStateRef.current.accounts
      .find((a) => a.id === latestStateRef.current.activeAccountId)
      ?.trades.map((t) => ({ ...t }));
    if (!previousTrades) return;

    updateActiveAccount((acc) => ({
      ...acc,
      trades: resetTrades(acc.trades),
    }));
    showToast('Reset ticks, logic, and mistakes.', () => {
      updateActiveAccount((acc) => ({ ...acc, trades: previousTrades }));
    });
  }, [updateActiveAccount, showToast]);

  // Dedicated reset button inside Logic & Mistakes (clears notes, keeps ticks)
  const handleResetNotes = useCallback(() => {
    const previousTrades = latestStateRef.current.accounts
      .find((a) => a.id === latestStateRef.current.activeAccountId)
      ?.trades.map((t) => ({ ...t }));
    if (!previousTrades) return;

    updateActiveAccount((acc) => ({
      ...acc,
      trades: resetTradeNotes(acc.trades),
    }));
    showToast('Cleared all logic and mistake notes.', () => {
      updateActiveAccount((acc) => ({ ...acc, trades: previousTrades }));
    });
  }, [updateActiveAccount, showToast]);

  const handleResetAll = useCallback(() => {
    const current = latestStateRef.current.accounts.find(
      (a) => a.id === latestStateRef.current.activeAccountId
    );
    if (!current) return;

    setConfirmState({
      open: true,
      title: `Reset ${current.name}?`,
      description:
        'This resets settings back to defaults (400 capital, 15 trades, 11% win/loss, 15% TP) and clears all ticks, logic, and mistakes for this account.',
      confirmLabel: 'Reset all',
      destructive: true,
      onConfirm: () => {
        const snapshot: TradingAccount = {
          ...current,
          settings: { ...current.settings },
          trades: current.trades.map((t) => ({ ...t })),
        };
        updateActiveAccount((acc) => ({
          ...acc,
          settings: {
            ...DEFAULT_SETTINGS,
            usdtInrRate: acc.settings.usdtInrRate,
          },
          trades: Array.from({ length: DEFAULT_SETTINGS.tradeCount }, (_, idx) => ({
            id: `${acc.id}_t${idx + 1}_${Date.now().toString(36)}`,
            status: 'pending',
            logic: '',
            mistake: '',
          })),
        }));
        showToast(`${current.name} reset.`, () => {
          updateActiveAccount(() => snapshot);
        });
      },
    });
  }, [updateActiveAccount, showToast]);

  const handleUpdateTradeNote = useCallback(
    (tradeId: string, field: 'logic' | 'mistake', value: string) => {
      updateActiveAccount((acc) => ({
        ...acc,
        trades: acc.trades.map((t) => (t.id === tradeId ? { ...t, [field]: value } : t)),
      }));
    },
    [updateActiveAccount]
  );

  const handleDeleteTrade = useCallback(
    (tradeId: string) => {
      const current = latestStateRef.current.accounts.find(
        (a) => a.id === latestStateRef.current.activeAccountId
      );
      if (!current || current.trades.length <= 1) return;

      const prevTrades: TradeEntry[] = current.trades.map((t) => ({ ...t }));
      const prevCount = current.settings.tradeCount;
      const removedIdx = current.trades.findIndex((t) => t.id === tradeId);

      updateActiveAccount((acc) => {
        const filtered = acc.trades.filter((t) => t.id !== tradeId);
        return {
          ...acc,
          settings: { ...acc.settings, tradeCount: filtered.length },
          trades: filtered,
        };
      });

      showToast(`Deleted Trade #${removedIdx + 1}.`, () => {
        updateActiveAccount((acc) => ({
          ...acc,
          settings: { ...acc.settings, tradeCount: prevCount },
          trades: prevTrades,
        }));
      });
    },
    [updateActiveAccount, showToast]
  );

  const handleAddAccount = useCallback(
    (name: string) => {
      const current = latestStateRef.current.accounts.find(
        (a) => a.id === latestStateRef.current.activeAccountId
      );
      const newAcc = createDefaultAccount(name, {
        usdtInrRate: current?.settings.usdtInrRate ?? DEFAULT_SETTINGS.usdtInrRate,
      });
      setState((prev) => ({
        ...prev,
        activeAccountId: newAcc.id,
        accounts: [...prev.accounts, newAcc],
      }));
      markAccountsDirty([newAcc.id], true);
      showToast(`Added "${newAcc.name}".`);
    },
    [markAccountsDirty, showToast]
  );

  const handleSelectAccount = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, activeAccountId: id }));
      markAccountsDirty([], true);
    },
    [markAccountsDirty]
  );

  const handleOpenAccount = useCallback(
    (id: string) => {
      handleSelectAccount(id);
      setActiveTab('planner');
    },
    [handleSelectAccount]
  );

  const handleOpenAccountLogic = useCallback(
    (id: string) => {
      handleSelectAccount(id);
      setActiveTab('logic');
    },
    [handleSelectAccount]
  );

  const handleRequestRename = useCallback((acc: TradingAccount) => {
    setRenameTarget(acc);
  }, []);

  const handleRenameSave = useCallback(
    (newName: string) => {
      if (!renameTarget) return;
      const targetId = renameTarget.id;
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((acc) =>
          acc.id === targetId
            ? { ...acc, name: newName, updatedAt: new Date().toISOString() }
            : acc
        ),
      }));
      markAccountsDirty([targetId]);
      showToast(`Renamed to "${newName}".`);
    },
    [renameTarget, markAccountsDirty, showToast]
  );

  const handleDeleteAccountRequest = useCallback(
    (account: TradingAccount) => {
      if (latestStateRef.current.accounts.length <= 1) return;
      setConfirmState({
        open: true,
        title: `Delete "${account.name}"?`,
        description:
          'This permanently removes this trading journal and all of its trades and notes.',
        confirmLabel: 'Delete account',
        destructive: true,
        onConfirm: () => {
          const snapshot = latestStateRef.current;
          setState((prev) => {
            const remaining = prev.accounts.filter((a) => a.id !== account.id);
            if (remaining.length === 0) return prev;
            const nextActive =
              prev.activeAccountId === account.id ? remaining[0].id : prev.activeAccountId;
            return {
              ...prev,
              activeAccountId: nextActive,
              accounts: remaining,
            };
          });
          markAccountsDirty([account.id], true);
          showToast(`Deleted "${account.name}".`, () => {
            setState(snapshot);
            markAccountsDirty(
              snapshot.accounts.map((a) => a.id),
              true
            );
          });
        },
      });
    },
    [markAccountsDirty, showToast]
  );

  const handleExportBackup = useCallback(() => {
    downloadBackupFile(latestStateRef.current);
    showToast('Backup file downloaded.');
  }, [showToast]);

  const handleCopyBackup = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(latestStateRef.current, null, 2));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const validated = validateBackupState(parsed);
          if (!validated) {
            showToast('Invalid backup file format.');
            return;
          }
          const prevIds = latestStateRef.current.accounts.map((a) => a.id);
          const nextIds = validated.accounts.map((a) => a.id);
          setState(validated);
          markAccountsDirty(Array.from(new Set([...prevIds, ...nextIds])), true);
          showToast(`Restored ${validated.accounts.length} account(s).`);
        } catch {
          showToast('Could not read backup JSON file.');
        }
      };
      reader.readAsText(file);
    },
    [markAccountsDirty, showToast]
  );

  const syncLabel =
    syncStatus === 'loading'
      ? 'Loading…'
      : syncStatus === 'saving'
        ? 'Saving…'
        : syncStatus === 'synced'
          ? 'Synced'
          : syncStatus === 'error'
            ? 'Sync retry'
            : 'Sign in';

  return (
    <div className="min-h-screen bg-[#f4f5f8] pb-12 text-[#0f172a]">
      <div className="mx-auto w-full max-w-6xl px-3 pt-3 sm:px-5 sm:pt-4">
        {/* Top App Bar */}
        <header className="mb-3 flex items-center justify-between gap-1.5 px-0.5 sm:gap-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="JOURNAL"
              className="h-8 w-8 shrink-0 rounded-[8px] sm:h-9 sm:w-9 sm:rounded-[9px]"
            />
            <h1 className="truncate whitespace-nowrap text-[17px] font-extrabold tracking-tight text-[#0a0c10] sm:text-xl">
              JOURNAL
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Cloud Sync / Google Sign-In */}
            <div className="relative">
              {user ? (
                <button
                  type="button"
                  onClick={() => setShowAccountMenu((prev) => !prev)}
                  aria-label="Cloud sync account menu"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#d8dce3] bg-white px-2 py-1.5 text-xs font-semibold text-[#1e293b] transition-colors hover:bg-[#eef1f6] sm:gap-1.5 sm:px-2.5"
                >
                  {syncStatus === 'error' ? (
                    <CloudOff className="h-3.5 w-3.5 text-[#c22333]" aria-hidden="true" />
                  ) : (
                    <Cloud className="h-3.5 w-3.5 text-[#008f4c]" aria-hidden="true" />
                  )}
                  <span>{syncLabel}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  aria-label="Sign in with Google for cloud backup"
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-[#d8dce3] bg-white px-2 py-1.5 text-xs font-semibold text-[#1e293b] transition-colors hover:bg-[#eef1f6] sm:gap-1.5 sm:px-2.5"
                >
                  <Cloud className="h-3.5 w-3.5 text-[#2654d5]" aria-hidden="true" />
                  <span>Sign in</span>
                </button>
              )}

              {showAccountMenu && user && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-[#d8dce3] bg-white p-2 shadow-lg"
                >
                  <div className="border-b border-[#eef1f5] px-2.5 py-2">
                    <div className="truncate text-xs font-bold text-[#0f172a]">
                      {user.displayName || 'Google Account'}
                    </div>
                    <div className="truncate text-[11px] text-[#64748b]">{user.email}</div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#c22333] hover:bg-[#fef2f2]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>

          </div>
        </header>

        <OfflineIndicator />

        {/* Account Selector + Primary 3-Tab Navigation Card */}
        <div className="mb-4 overflow-hidden rounded-xl border border-[#d8dce3] bg-white">
          <div className="flex items-center gap-3 px-4 py-3">
            <label
              htmlFor="account-selector"
              className="shrink-0 text-sm font-bold text-[#0f172a]"
            >
              Account
            </label>
            <div className="relative min-w-0 flex-1">
              <select
                id="account-selector"
                value={activeAccount.id}
                onChange={(e) => handleSelectAccount(e.target.value)}
                className="h-11 w-full appearance-none truncate rounded-xl border border-[#cfd5df] bg-[#f4f5f8] pl-3.5 pr-9 text-sm font-bold text-[#0f172a] outline-none transition focus:border-[#2654d5] focus:bg-white focus:ring-2 focus:ring-[#2654d5]/15 cursor-pointer"
              >
                {state.accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.trades.length} trades)
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#475569]"
                aria-hidden="true"
              />
            </div>
          </div>

          <nav
            role="tablist"
            aria-label="Journal views"
            className="grid grid-cols-3 border-t border-[#e5e7eb]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'planner'}
              onClick={() => setActiveTab('planner')}
              className={`min-h-[46px] px-2 py-2.5 text-center text-sm font-bold transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2654d5] cursor-pointer ${
                activeTab === 'planner'
                  ? 'bg-[#2654d5] text-white'
                  : 'bg-white text-[#0f172a] hover:bg-[#f4f6fa]'
              }`}
            >
              Planner
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'logic'}
              aria-label="Logic & Mistakes"
              onClick={() => setActiveTab('logic')}
              className={`min-h-[46px] border-x border-[#e5e7eb] px-2 py-2.5 text-center text-sm font-bold transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2654d5] cursor-pointer ${
                activeTab === 'logic'
                  ? 'bg-[#2654d5] text-white'
                  : 'bg-white text-[#0f172a] hover:bg-[#f4f6fa]'
              }`}
            >
              Logic &amp; Mistakes
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'accounts'}
              onClick={() => setActiveTab('accounts')}
              className={`min-h-[46px] px-2 py-2.5 text-center text-sm font-bold transition-colors whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2654d5] cursor-pointer ${
                activeTab === 'accounts'
                  ? 'bg-[#2654d5] text-white'
                  : 'bg-white text-[#0f172a] hover:bg-[#f4f6fa]'
              }`}
            >
              Accounts ({state.accounts.length})
            </button>
          </nav>
        </div>

        {/* Active View */}
        <main>
          {activeTab === 'planner' && (
            <PlannerView
              account={activeAccount}
              metrics={activeMetrics}
              isRefreshingRate={isRefreshingRate}
              rateMeta={rateMeta}
              onRefreshRate={() => void fetchLiveRate(true)}
              onUpdateSettings={handleUpdateSettings}
              onToggleTrade={handleToggleTrade}
              onResetTicks={handleResetTicks}
              onResetAll={handleResetAll}
              onExportBackup={handleExportBackup}
              onCopyBackup={handleCopyBackup}
              onImportBackup={handleImportBackup}
            />
          )}

          {activeTab === 'logic' && (
            <LogicMistakesView
              account={activeAccount}
              onUpdateTradeNote={handleUpdateTradeNote}
              onDeleteTrade={handleDeleteTrade}
              onResetNotes={handleResetNotes}
            />
          )}

          {activeTab === 'accounts' && (
            <AccountsView
              accounts={state.accounts}
              activeAccountId={activeAccount.id}
              onAddAccount={handleAddAccount}
              onOpenAccount={handleOpenAccount}
              onOpenAccountLogic={handleOpenAccountLogic}
              onRequestRename={handleRequestRename}
              onRequestDelete={handleDeleteAccountRequest}
            />
          )}
        </main>
      </div>

      {/* Undo / Status Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-[#0f172a] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          <span className="truncate">{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/25 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Undo
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        destructive={confirmState.destructive}
        onConfirm={confirmState.onConfirm}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />

      <RenameModal
        open={renameTarget !== null}
        currentName={renameTarget?.name ?? ''}
        onSave={handleRenameSave}
        onClose={() => setRenameTarget(null)}
      />
    </div>
  );
}
