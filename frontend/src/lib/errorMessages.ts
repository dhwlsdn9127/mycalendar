// PR-25 에러 코드 → 사용자 문구. 문구는 docs/4-wireframes.md 기준이다.
import { ApiError } from "../api/client";
import type { ErrorCode, FieldErrorCode } from "../api/types";
import { t } from "../i18n";

export const SESSION_EXPIRED_MESSAGE = "다시 로그인하세요";
export const LOAD_FAILED_MESSAGE = "불러오지 못했습니다";

const errorMessages: Record<ErrorCode, string> = {
  VALIDATION_FAILED: "입력값을 확인하세요",
  SHARE_SELF_REQUEST: "자기 자신에게는 요청할 수 없습니다",
  AUTH_INVALID_CREDENTIALS: "로그인ID 또는 비밀번호가 올바르지 않습니다",
  AUTH_TOKEN_INVALID: SESSION_EXPIRED_MESSAGE,
  AUTH_REFRESH_INVALID: SESSION_EXPIRED_MESSAGE,
  FORBIDDEN: "볼 수 없는 일정입니다",
  SCHEDULE_NOT_FOUND: "볼 수 없는 일정입니다",
  CATEGORY_NOT_FOUND: "카테고리를 찾을 수 없습니다",
  SHARE_REQUEST_NOT_FOUND: "공유 요청을 찾을 수 없습니다",
  TARGET_USER_NOT_FOUND: "해당 로그인ID의 사용자를 찾을 수 없습니다",
  LOGIN_ID_TAKEN: "이미 사용 중인 로그인ID입니다",
  CATEGORY_NAME_TAKEN: "이미 있는 카테고리 이름입니다",
  DEFAULT_CATEGORY_UNDELETABLE: "기본 카테고리는 삭제할 수 없습니다",
  SHARE_ALREADY_ACTIVE: "이미 진행 중인 공유가 있습니다",
  SHARE_INVALID_STATE: "이미 처리되었거나 처리할 수 없는 요청입니다",
  RATE_LIMITED: "잠시 후 다시 시도하세요",
  INTERNAL_ERROR: LOAD_FAILED_MESSAGE,
};

const fieldMessages: Record<FieldErrorCode, string> = {
  REQUIRED: "필수 입력입니다",
  TOO_SHORT: "너무 짧습니다",
  TOO_LONG: "너무 깁니다",
  INVALID_FORMAT: "형식이 올바르지 않습니다",
  END_BEFORE_START: "시작이 종료보다 늦을 수 없습니다",
  UNTIL_BEFORE_START: "반복 종료일은 시작일 이후여야 합니다",
};

// 필드별 문구(와이어프레임). 키는 `<필드>.<코드>`, 없으면 코드별 기본 문구를 쓴다.
const fieldOverrides: Record<string, string> = {
  "loginId.REQUIRED": "로그인ID를 입력하세요",
  "loginId.TOO_SHORT": "로그인ID는 4~20자입니다",
  "loginId.TOO_LONG": "로그인ID는 4~20자입니다",
  "loginId.INVALID_FORMAT": "영문 소문자·숫자·밑줄만 쓸 수 있습니다",
  "password.REQUIRED": "비밀번호를 입력하세요",
  "password.TOO_SHORT": "비밀번호는 8~64자입니다",
  "password.TOO_LONG": "비밀번호는 8~64자입니다",
  "password.INVALID_FORMAT": "영문과 숫자를 포함해야 합니다",
  "name.REQUIRED": "이름을 입력하세요",
  "name.TOO_LONG": "이름이 너무 깁니다",
  "title.REQUIRED": "제목을 입력하세요",
  "title.TOO_LONG": "제목은 100자 이하입니다",
  "memo.TOO_LONG": "메모는 1,000자 이하입니다",
  "message.REQUIRED": "요청 이유를 입력하세요",
  "message.TOO_LONG": "요청 이유는 1~200자입니다",
  "categoryIds.REQUIRED": "공유할 카테고리를 1개 이상 선택하세요",
  "startTime.REQUIRED": "시간을 입력하세요",
  "endTime.REQUIRED": "시간을 입력하세요",
};

export function fieldErrorMessage(field: string, code: FieldErrorCode): string {
  return t(
    fieldOverrides[`${field}.${code}`] ?? fieldMessages[code] ?? fieldMessages.INVALID_FORMAT,
  );
}

/** 카테고리 이름 필드(`name`)는 사용자 이름과 필드 키가 같아 별도 문구를 쓴다(SCR-07). */
export function categoryNameMessage(code: FieldErrorCode): string {
  return code === "REQUIRED" || code === "TOO_SHORT"
    ? t("이름을 입력하세요")
    : code === "TOO_LONG"
      ? t("이름은 20자 이하입니다")
      : fieldErrorMessage("categoryName", code);
}

/** 모르는 코드(서버가 추가한 코드)는 HTTP 상태로 처리한다. */
export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return t(LOAD_FAILED_MESSAGE);
  const known = (errorMessages as Record<string, string | undefined>)[error.code];
  if (known) return t(known);
  if (error.status === 401) return t(SESSION_EXPIRED_MESSAGE);
  if (error.status === 403 || error.status === 404) return t(errorMessages.SCHEDULE_NOT_FOUND);
  if (error.status === 429) return t(errorMessages.RATE_LIMITED);
  return t(LOAD_FAILED_MESSAGE);
}
