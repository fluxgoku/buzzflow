"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { appConfig } from "@/lib/config";
import { ApiError } from "@/services/api-error";
import { authService } from "@/features/auth/services/auth-service";
import type {
  AuthMeResponse,
  AuthStatus,
  AuthUser,
  AuthWorkspace,
  LoginPayload,
} from "@/features/auth/types";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  workspaces: AuthWorkspace[];
  activeWorkspaceId: string | null;
  activeWorkspace: AuthWorkspace | null;
  authEnabled: boolean;
  login: (payload: LoginPayload) => Promise<AuthMeResponse>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthMeResponse | null>;
  selectWorkspace: (workspaceId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const authEnabled = appConfig.authEnabled;
  const [status, setStatus] = useState<AuthStatus>(
    authEnabled ? "loading" : "disabled"
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<AuthWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);

  const applySession = useCallback((data: AuthMeResponse) => {
    setUser(data.user);
    setWorkspaces(data.workspaces);
    setActiveWorkspaceId((current) =>
      current && data.workspaces.some((w) => w.id === current)
        ? current
        : (data.workspaces[0]?.id ?? null)
    );
    setStatus("authenticated");
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setStatus(authEnabled ? "unauthenticated" : "disabled");
  }, [authEnabled]);

  const refreshSession = useCallback(async (): Promise<AuthMeResponse | null> => {
    if (!authEnabled) return null;
    try {
      const data = await authService.getMe();
      applySession(data);
      return data;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        clearSession();
        return null;
      }
      clearSession();
      return null;
    }
  }, [authEnabled, applySession, clearSession]);

  useEffect(() => {
    if (!authEnabled) return;
    let active = true;
    authService
      .getMe()
      .then((data) => {
        if (active) applySession(data);
      })
      .catch(() => {
        if (active) clearSession();
      });
    return () => {
      active = false;
    };
  }, [authEnabled, applySession, clearSession]);

  const login = useCallback(
    async (payload: LoginPayload): Promise<AuthMeResponse> => {
      const data = await authService.login(payload);
      applySession(data);
      return data;
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      if (authEnabled) {
        await authService.logout();
      }
    } finally {
      clearSession();
    }
  }, [authEnabled, clearSession]);

  const selectWorkspace = useCallback(
    (workspaceId: string) => {
      // Only allow switching to workspaces confirmed by backend membership.
      if (workspaces.some((w) => w.id === workspaceId)) {
        setActiveWorkspaceId(workspaceId);
      }
    },
    [workspaces]
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      workspaces,
      activeWorkspaceId: activeWorkspace?.id ?? null,
      activeWorkspace,
      authEnabled,
      login,
      logout,
      refreshSession,
      selectWorkspace,
    }),
    [
      status,
      user,
      workspaces,
      activeWorkspace,
      authEnabled,
      login,
      logout,
      refreshSession,
      selectWorkspace,
    ]
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
