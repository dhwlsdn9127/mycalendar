import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import * as authApi from "../../api/auth";
import { onSessionExpired } from "../../api/client";
import type { LoginRequest, SignupRequest, UserSummary } from "../../api/types";
import { AuthContext, type AuthContextValue, type AuthStatus } from "./AuthContext";

interface AuthState {
  user: UserSummary | null;
  status: AuthStatus;
}

const ANONYMOUS: AuthState = { user: null, status: "anonymous" };

/** 앱 시작 시 재발급으로 세션을 복원한다(SC-02). AT는 api/client 메모리에만 있다. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ user: null, status: "loading" });
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    let alive = true;
    // StrictMode에서 effect가 두 번 돌아도 refreshSession이 단일 promise로 재발급을 1번만 보낸다.
    authApi
      .refresh()
      .then((user) => alive && setState({ user, status: "authenticated" }))
      .catch(() => alive && setState(ANONYMOUS));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        setState(ANONYMOUS);
        queryClient.clear();
        setSessionExpired(true);
      }),
    [queryClient],
  );

  const enter = useCallback((user: UserSummary) => {
    setSessionExpired(false);
    setState({ user, status: "authenticated" });
  }, []);

  const login = useCallback((body: LoginRequest) => authApi.login(body).then(enter), [enter]);
  const signup = useCallback((body: SignupRequest) => authApi.signup(body).then(enter), [enter]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // 서버 호출이 실패해도 이 브라우저의 로그인 상태는 끝낸다.
    }
    setState(ANONYMOUS);
    setSessionExpired(false); // 명시적 로그아웃에는 만료 안내를 띄우지 않는다.
    queryClient.clear(); // 뒤로 가기해도 이전 사용자의 데이터가 남지 않게 한다.
  }, [queryClient]);

  const endSession = useCallback(() => {
    setState(ANONYMOUS);
    setSessionExpired(false);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, sessionExpired, login, signup, logout, endSession }),
    [state, sessionExpired, login, signup, logout, endSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
