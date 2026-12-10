import { createContext } from "react";
import type { LoginRequest, SignupRequest, UserSummary } from "../../api/types";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  user: UserSummary | null;
  status: AuthStatus;
  /** 재발급 실패로 세션이 끝났다(로그인 화면에 `다시 로그인하세요`를 보인다). */
  sessionExpired: boolean;
  login: (body: LoginRequest) => Promise<void>;
  signup: (body: SignupRequest) => Promise<void>;
  logout: () => Promise<void>;
  /** 서버가 이미 세션을 끝낸 경우(회원 탈퇴): API 호출 없이 이 브라우저의 로그인 상태·캐시만 비운다. */
  endSession: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
