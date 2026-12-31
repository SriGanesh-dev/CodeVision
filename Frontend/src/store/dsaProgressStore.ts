import { create } from 'zustand';
import type { DsaItemStatus } from '../data/striverDsaMap';

const PROGRESS_STORAGE_KEY = 'codevision-dsa-map-progress';

function loadLocalProgress(): Record<string, DsaItemStatus> {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DsaItemStatus>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalProgress(progress: Record<string, DsaItemStatus>) {
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
}

interface DsaProgressState {
  progress: Record<string, DsaItemStatus>;
  setStatus: (problemId: string, status: DsaItemStatus) => void;
  cycleStatus: (problemId: string) => void;
  resetAll: () => void;
}

/**
 * Standalone Striver A2Z DSA Map store — decoupled from authentication.
 * Stores local progress directly in browser localStorage.
 */
export const useDsaProgressStore = create<DsaProgressState>((set, get) => ({
  progress: loadLocalProgress(),

  setStatus: (problemId, status) => {
    const next = { ...get().progress };
    if (status === 'not_started') delete next[problemId];
    else next[problemId] = status;
    saveLocalProgress(next);
    set({ progress: next });
  },

  cycleStatus: (problemId) => {
    const current = get().progress[problemId] ?? 'not_started';
    const nextStatus: DsaItemStatus =
      current === 'not_started' ? 'learning' : current === 'learning' ? 'solved' : 'not_started';
    get().setStatus(problemId, nextStatus);
  },

  resetAll: () => {
    saveLocalProgress({});
    set({ progress: {} });
  },
}));
