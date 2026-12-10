export const API_BASE = "http://localhost:3000";

export const USER = { userId: 1, loginId: "minsu01", name: "민수" };

export const FRESH_TOKEN = "at-fresh";

export const tokenBody = (accessToken = FRESH_TOKEN) => ({
  accessToken,
  tokenType: "Bearer",
  expiresIn: 900,
});

export const errorBody = (code: string, fields?: Record<string, string>) => ({
  error: { code, message: "dev message", ...(fields ? { fields } : {}) },
});

/** swagger.yaml components.schemas.ErrorCode / FieldErrorCode (고정 목록, 문서 변경 시 함께 갱신). */
export const SWAGGER_ERROR_CODES = [
  "VALIDATION_FAILED",
  "SHARE_SELF_REQUEST",
  "AUTH_INVALID_CREDENTIALS",
  "AUTH_TOKEN_INVALID",
  "AUTH_REFRESH_INVALID",
  "FORBIDDEN",
  "SCHEDULE_NOT_FOUND",
  "CATEGORY_NOT_FOUND",
  "SHARE_REQUEST_NOT_FOUND",
  "TARGET_USER_NOT_FOUND",
  "LOGIN_ID_TAKEN",
  "CATEGORY_NAME_TAKEN",
  "DEFAULT_CATEGORY_UNDELETABLE",
  "SHARE_ALREADY_ACTIVE",
  "SHARE_INVALID_STATE",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
] as const;

export const SWAGGER_FIELD_CODES = [
  "REQUIRED",
  "TOO_SHORT",
  "TOO_LONG",
  "INVALID_FORMAT",
  "END_BEFORE_START",
  "UNTIL_BEFORE_START",
] as const;
