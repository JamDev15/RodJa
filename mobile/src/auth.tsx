import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { api, onSessionExpired, setApiSession, type Session } from "./api";

const KEY = "tenanthub.session";

type Login =
  | { mode: "landlord"; email: string; password: string }
  | { mode: "tenant"; phone: string; pin: string };

interface AuthState {
  ready: boolean;
  session: Session | null;
  signIn: (login: Login) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);

  const apply = useCallback(async (s: Session | null) => {
    setApiSession(s);
    setSession(s);
    if (s) await SecureStore.setItemAsync(KEY, JSON.stringify(s));
    else await SecureStore.deleteItemAsync(KEY);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(KEY);
        const saved = raw ? (JSON.parse(raw) as Session) : null;
        if (saved && new Date(saved.expiresAt).getTime() > Date.now()) {
          setApiSession(saved);
          setSession(saved);
        } else if (saved) {
          await SecureStore.deleteItemAsync(KEY);
        }
      } catch {
        // A damaged saved sign-in just means signing in again.
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    onSessionExpired(() => void apply(null));
  }, [apply]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      session,
      signIn: async (login) => {
        const s = await api.post<Session>("/api/auth/mobile", login);
        await apply(s);
      },
      signOut: () => apply(null),
    }),
    [ready, session, apply],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export const isTenant = (s: Session | null) => s?.user.role === "TENANT";
