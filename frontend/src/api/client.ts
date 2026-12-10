import { logger } from "../lib/logger";
import type { ApiErrorCode, AuthTokenResponse, ErrorResponse, FieldErrorCode } from "./types";

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fields?: Record<string, FieldErrorCode>;

  constructor(status: number, code: ApiErrorCode, fields?: Record<string, FieldErrorCode>) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

// Access Token은 모듈 메모리에만 둔다(localStorage·sessionStorage·쿠키 금지, NFR-05).
let accessToken: string | null = null;

export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

const expiredListeners = new Set<() => void>();

/** 재발급 실패로 세션이 끝났을 때 호출될 콜백을 등록한다. 해제 함수를 돌려준다. */
export function onSessionExpired(cb: () => void): () => void {
  expiredListeners.add(cb);
  return () => expiredListeners.delete(cb);
}

type Query = Record<string, string | number | boolean | readonly (string | number)[] | undefined>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Query;
  /** false면 Bearer 헤더를 붙이지 않고 401에도 재발급하지 않는다(로그인·가입·재발급). */
  auth?: boolean;
}

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
    else params.append(key, String(value));
  }
  const qs = params.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ""}`;
}

async function send(path: string, opts: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: "include",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR");
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const { error } = (await res.json()) as ErrorResponse;
    return new ApiError(res.status, error.code, error.fields);
  } catch {
    return new ApiError(res.status, "INTERNAL_ERROR");
  }
}

// 모듈 수준 단일 promise: 동시 401과 StrictMode의 이중 effect가 재발급을 한 번만 보내게 한다.
// RT는 rotation되므로 같은 RT를 두 번 보내면 서버가 세션을 폐기한다(PPQ-06).
let refreshing: Promise<void> | null = null;

/** RT 쿠키로 AT를 재발급한다. 실패하면 AT를 버리고 ApiError를 던진다(콜백은 호출하지 않는다). */
export function refreshSession(): Promise<void> {
  refreshing ??= (async () => {
    const res = await send("/v1/auth/refresh", { method: "POST", auth: false }, null);
    if (!res.ok) {
      setAccessToken(null);
      throw await toApiError(res);
    }
    setAccessToken(((await res.json()) as AuthTokenResponse).accessToken);
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function expireSession() {
  setAccessToken(null);
  logger.warn("session expired");
  expiredListeners.forEach((cb) => cb());
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const useAuth = opts.auth !== false;
  const tokenUsed = useAuth ? accessToken : null;
  let res = await send(path, opts, tokenUsed);

  if (res.status === 401 && useAuth) {
    // 다른 요청이 이미 재발급했다면(토큰이 바뀜) 다시 재발급하지 않고 재시도만 한다.
    if (getAccessToken() === tokenUsed) {
      try {
        await refreshSession();
      } catch {
        expireSession();
        throw await toApiError(res);
      }
    }
    res = await send(path, opts, getAccessToken());
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
