import { useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import App from './App';
import AuthScreen, { type AuthUser } from './components/AuthScreen';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const TOKEN_KEY = 'codevision-auth-token';
const USER_KEY = 'codevision-auth-user';

export default function RootApp() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? '');
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const stored = localStorage.getItem(USER_KEY);
      return stored ? (JSON.parse(stored) as AuthUser) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!token) return;
    let active = true;
    void fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          setToken('');
          setUser(null);
          return;
        }
        const data = (await response.json()) as { user?: AuthUser };
        if (data.user) {
          localStorage.setItem(USER_KEY, JSON.stringify(data.user));
          setUser(data.user);
        }
      })
      .catch(() => {
        // Keep current session state if backend is momentarily offline
      });
    return () => {
      active = false;
    };
  }, [token]);

  const authenticate = (nextToken: string, nextUser: AuthUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
    toast.success(`Welcome, ${nextUser.name}!`);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken('');
    setUser(null);
    toast.info('Signed out successfully.');
  };

  return (
    <>
      {!token || !user ? (
        <AuthScreen onAuthenticated={authenticate} />
      ) : (
        <App token={token} user={user} onLogout={logout} />
      )}
      <Toaster position="bottom-right" richColors closeButton />
    </>
  );
}
