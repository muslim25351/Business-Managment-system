import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setUnauthorizedHandler, TOKEN_KEY } from './api';
import { configureFormat } from './format';
import type { Settings, User } from './types';

interface AuthState {
  user: User | null;
  settings: Settings | null;
  token: string | null;
  loading: boolean;
  isAdmin: boolean;
  login: (token: string) => void;
  logout: (opts?: { silent?: boolean }) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: ['auth', 'me', token],
    enabled: !!token,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => (await api.get<{ user: User; settings: Settings }>('/auth/me')).data,
  });

  useEffect(() => {
    if (me.data?.settings) configureFormat({ currency: me.data.settings.currency, timezone: me.data.settings.timezone });
  }, [me.data?.settings]);

  const logout = useCallback(
    (opts?: { silent?: boolean }) => {
      if (!opts?.silent && localStorage.getItem(TOKEN_KEY)) api.post('/auth/logout').catch(() => undefined);
      localStorage.removeItem(TOKEN_KEY);
      setToken(null);
      qc.clear();
    },
    [qc],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => logout({ silent: true }));
  }, [logout]);

  const login = useCallback(
    (newToken: string) => {
      localStorage.setItem(TOKEN_KEY, newToken);
      qc.clear();
      setToken(newToken);
    },
    [qc],
  );

  const value = useMemo<AuthState>(
    () => ({
      user: me.data?.user ?? null,
      settings: me.data?.settings ?? null,
      token,
      loading: !!token && me.isLoading,
      isAdmin: me.data?.user.role === 'ADMIN',
      login,
      logout,
    }),
    [me.data, me.isLoading, token, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
