// 입력 길이·형식 상수(서버 값이 기준, PR-19). 서버 필드 오류 코드가 최종 판정이다.
import type { FieldErrorCode } from "../api/types";

export const LOGIN_ID_MIN = 4;
export const LOGIN_ID_MAX = 20;
export const LOGIN_ID_PATTERN = /^[a-z0-9_]+$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;
export const USER_NAME_MIN = 1;
export const USER_NAME_MAX = 30;
export const CATEGORY_NAME_MAX = 20;
export const SCHEDULE_TITLE_MAX = 100;
export const SCHEDULE_MEMO_MAX = 1000;
export const SHARE_MESSAGE_MAX = 200;

/** 길이는 코드 포인트 기준이다(이모지 1개 = 1자). */
export const length = (s: string) => [...s].length;

type Check = FieldErrorCode | null;

function lengthCheck(value: string, min: number, max: number): Check {
  const n = length(value);
  if (n === 0) return "REQUIRED";
  if (n < min) return "TOO_SHORT";
  if (n > max) return "TOO_LONG";
  return null;
}

/** 앞뒤 공백을 제거한 뒤 검증한다. */
export function checkLoginId(raw: string): Check {
  const v = raw.trim();
  return (
    lengthCheck(v, LOGIN_ID_MIN, LOGIN_ID_MAX) ??
    (LOGIN_ID_PATTERN.test(v) ? null : "INVALID_FORMAT")
  );
}

/** 비밀번호는 공백을 제거하지 않는다. 영문과 숫자를 각각 1자 이상 포함해야 한다. */
export function checkPassword(v: string): Check {
  return (
    lengthCheck(v, PASSWORD_MIN, PASSWORD_MAX) ??
    (/[A-Za-z]/.test(v) && /[0-9]/.test(v) ? null : "INVALID_FORMAT")
  );
}

export const checkUserName = (raw: string): Check =>
  lengthCheck(raw.trim(), USER_NAME_MIN, USER_NAME_MAX);

/** 앞뒤 공백 제거 후 1~20자(PQ-02). */
export const checkCategoryName = (raw: string): Check =>
  lengthCheck(raw.trim(), 1, CATEGORY_NAME_MAX);

/** 앞뒤 공백 제거 후 1~100자(Q-24). */
export const checkScheduleTitle = (raw: string): Check =>
  lengthCheck(raw.trim(), 1, SCHEDULE_TITLE_MAX);

/** 선택 입력. 비어 있으면 통과, 1,000자 초과만 오류. */
export const checkScheduleMemo = (raw: string): Check =>
  length(raw.trim()) > SCHEDULE_MEMO_MAX ? "TOO_LONG" : null;
