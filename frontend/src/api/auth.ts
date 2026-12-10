import { refreshSession, request, setAccessToken } from "./client";
import type { AuthTokenResponse, LoginRequest, SignupRequest, UserSummary } from "./types";

export const getMe = () => request<UserSummary>("/v1/me");

async function authenticate(
  path: string,
  body: LoginRequest | SignupRequest,
): Promise<UserSummary> {
  const { accessToken } = await request<AuthTokenResponse>(path, {
    method: "POST",
    body,
    auth: false,
  });
  setAccessToken(accessToken);
  return getMe();
}

/** 응답에 사용자 정보가 없어 AT를 받은 뒤 GET /v1/me로 채운다. */
export const login = (body: LoginRequest) => authenticate("/v1/auth/login", body);
export const signup = (body: SignupRequest) => authenticate("/v1/auth/signup", body);

/** 앱 시작 시 세션 복원: 재발급(단일 promise) 후 내 정보를 돌려준다. */
export async function refresh(): Promise<UserSummary> {
  await refreshSession();
  return getMe();
}

/** DELETE /v1/me: 모든 기기의 세션이 끝난다. 성공하면 이 브라우저의 AT도 버린다. */
export async function withdraw(): Promise<void> {
  await request<void>("/v1/me", { method: "DELETE" });
  setAccessToken(null);
}

export async function logout(): Promise<void> {
  try {
    await request<void>("/v1/auth/logout", { method: "POST" });
  } finally {
    setAccessToken(null);
  }
}
