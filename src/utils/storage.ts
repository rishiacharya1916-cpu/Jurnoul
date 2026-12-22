import type { JournalState } from '../types/journal';
import { createInitialState, validateBackupState } from './journalMath';

const STORAGE_KEY = 'journal_trading_planner_v1';
const CLOUD_HINT_KEY = 'journal_cloud_session_v1';
const PENDING_SYNC_KEY = 'journal_pending_sync_v1';

export function loadJournalState(): JournalState {
  if (typeof window === 'undefined') {
    return createInitialState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialState();
    }
    const parsed = JSON.parse(raw);
    return validateBackupState(parsed) ?? createInitialState();
  } catch {
    return createInitialState();
  }
}

export function saveJournalState(state: JournalState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function hasCloudSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(CLOUD_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCloudSessionHint(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(CLOUD_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(CLOUD_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export interface PendingSyncData {
  accountIds: string[];
  prefs: boolean;
}

export function loadPendingSync(): PendingSyncData {
  if (typeof window === 'undefined') return { accountIds: [], prefs: false };
  try {
    const raw = window.localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return { accountIds: [], prefs: false };
    const parsed = JSON.parse(raw) as Partial<PendingSyncData>;
    return {
      accountIds: Array.isArray(parsed.accountIds) ? parsed.accountIds.filter(Boolean) : [],
      prefs: parsed.prefs === true,
    };
  } catch {
    return { accountIds: [], prefs: false };
  }
}

export function savePendingSync(data: PendingSyncData): void {
  if (typeof window === 'undefined') return;
  try {
    if (data.accountIds.length === 0 && !data.prefs) {
      window.localStorage.removeItem(PENDING_SYNC_KEY);
      return;
    }
    window.localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function downloadBackupFile(state: JournalState): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `journal-backup-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
