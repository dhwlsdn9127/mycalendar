// 오류 코드 → HTTP 상태(PR-25, swagger ErrorCode).
export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  SHARE_SELF_REQUEST: 400,
  AUTH_INVALID_CREDENTIALS: 401,
  AUTH_TOKEN_INVALID: 401,
  AUTH_REFRESH_INVALID: 401,
  FORBIDDEN: 403,
  SCHEDULE_NOT_FOUND: 404,
  CATEGORY_NOT_FOUND: 404,
  SHARE_REQUEST_NOT_FOUND: 404,
  TARGET_USER_NOT_FOUND: 404,
  LOGIN_ID_TAKEN: 409,
  CATEGORY_NAME_TAKEN: 409,
  DEFAULT_CATEGORY_UNDELETABLE: 409,
  SHARE_ALREADY_ACTIVE: 409,
  SHARE_INVALID_STATE: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export type FieldErrorCode =
  | "REQUIRED"
  | "TOO_SHORT"
  | "TOO_LONG"
  | "INVALID_FORMAT"
  | "END_BEFORE_START"
  | "UNTIL_BEFORE_START";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly fields?: Record<string, FieldErrorCode>;

  constructor(
    code: ErrorCode,
    message?: string,
    fields?: Record<string, FieldErrorCode>,
  ) {
    super(message ?? code);
    this.code = code;
    this.fields = fields;
  }
}
