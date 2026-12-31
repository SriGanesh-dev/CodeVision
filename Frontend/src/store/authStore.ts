import { create } from 'zustand';
import { API_BASE_URL } from '../hooks/useTraceRunner';
import type { DsaItemStatus } from '../data/striverDsaMap';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  progress: Record<string, DsaItemStatus>;
}

const TOKEN_STORAGE_KEY = 'codevision-auth-token';

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  error: string | null;

  clearError: () => void;
  restoreSession: () => Promise<Record<string, DsaItemStatus> | null>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  syncProgress: (progress: Record<string, DsaItemStatus>) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: readStoredToken(),
  loading: false,
  error: null,

  clearError: () => set({ error: null }),

  restoreSession: async () => {
    const token = get().token;
    if (!token) return null;
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        writeStoredToken(null);
        set({ user: null, token: null });
        return null;
      }
      const data = (await response.json()) as { user: AuthUser };
      set({ user: data.user });
      return data.user.progress ?? {};
    } catch {
      return null;
    }
  },

  register: async (name, email, password) => {
    set({ loading: true, error: null });
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = (await response.json()) as { user?: AuthUser; token?: string; error?: string };
      if (!response.ok || !data.user || !data.token) {
        set({ error: data.error ?? 'Registration failed.', loading: false });
        return false;
      }
      writeStoredToken(data.token);
      set({ user: data.user, token: data.token, loading: false, error: null });
      return true;
    } catch {
      set({ error: 'Could not reach authentication server.', loading: false });
      return false;
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json()) as { user?: AuthUser; token?: string; error?: string };
      if (!response.ok || !data.user || !data.token) {
        set({ error: data.error ?? 'Invalid credentials.', loading: false });
        return false;
      }
      writeStoredToken(data.token);
      set({ user: data.user, token: data.token, loading: false, error: null });
      return true;
    } catch {
      set({ error: 'Could not reach authentication server.', loading: false });
      return false;
    }
  },

  logout: async () => {
    const token = get().token;
    if (token) {
      try {
        await fetch(`${API_BASE_URL}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network error on logout
      }
    }
    writeStoredToken(null);
    set({ user: null, token: null, error: null });
  },

  syncProgress: async (progress) => {
    const { token, user } = get();
    if (!token || !user) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/progress`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ progress }),
      });
      if (response.ok) {
        const data = (await response.json()) as { user: AuthUser };
        set({ user: data.user });
      }
    } catch {
      // Keep local progress; sync later
    }
  },
}));
