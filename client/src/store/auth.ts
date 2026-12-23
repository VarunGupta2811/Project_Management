import { create } from "zustand";
import { apiRequest, setCsrfToken } from "../api/client";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
};

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  loadSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: true,
  loadSession: async () => {
    try {
      const result = await apiRequest<{ user: AuthUser; csrfToken: string }>("/auth/me");
      setCsrfToken(result.csrfToken);
      set({ user: result.user, loading: false });
    } catch {
      set({ user: null, loading: false });
    }
  },
  login: async (email, password) => {
    const result = await apiRequest<{ csrfToken: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setCsrfToken(result.csrfToken);
    const session = await apiRequest<{ user: AuthUser }>("/auth/me");
    set({ user: session.user, loading: false });
  },
  logout: async () => {
    await apiRequest("/auth/logout", { method: "POST" });
    setCsrfToken(null);
    set({ user: null, loading: false });
  },
}));
