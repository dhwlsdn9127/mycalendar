import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { SWAGGER_ERROR_CODES, SWAGGER_FIELD_CODES } from "../test/fixtures";
import { SESSION_EXPIRED_MESSAGE, errorMessage, fieldErrorMessage } from "./errorMessages";

const err = (status: number, code: string) => new ApiError(status, code as never);

describe("errorMessages: swagger 고정 목록 대조", () => {
  it.each(SWAGGER_ERROR_CODES)("오류 코드 %s에 문구가 있다", (code) => {
    const msg = errorMessage(err(400, code));
    expect(msg.trim().length).toBeGreaterThan(0);
    expect(msg).not.toBe(code); // 코드 문자열 그대로 노출 금지(PR-07)
  });

  it.each(SWAGGER_FIELD_CODES)("필드 코드 %s에 문구가 있다(임의 필드·알려진 필드 모두)", (code) => {
    for (const field of ["unknownField", "title", "loginId", "password", "name"]) {
      const msg = fieldErrorMessage(field, code);
      expect(msg.trim().length).toBeGreaterThan(0);
      expect(msg).not.toBe(code);
    }
  });

  it("필드 코드 문구는 영문 코드 그대로가 아니라 한국어다", () => {
    for (const code of SWAGGER_FIELD_CODES) expect(fieldErrorMessage("x", code)).toMatch(/[가-힣]/);
    for (const code of SWAGGER_ERROR_CODES) expect(errorMessage(err(400, code))).toMatch(/[가-힣]/);
  });
});

describe("errorMessages: 와이어프레임 문구", () => {
  it("429 RATE_LIMITED는 `잠시 후 다시 시도하세요`", () => {
    expect(errorMessage(err(429, "RATE_LIMITED"))).toBe("잠시 후 다시 시도하세요");
  });
  it("로그인 실패는 어느 값이 틀렸는지 구분하지 않는 문구", () => {
    expect(errorMessage(err(401, "AUTH_INVALID_CREDENTIALS"))).toBe(
      "로그인ID 또는 비밀번호가 올바르지 않습니다",
    );
  });
  it("중복 로그인ID", () => {
    expect(errorMessage(err(409, "LOGIN_ID_TAKEN"))).toBe("이미 사용 중인 로그인ID입니다");
  });
  it("세션 만료는 `다시 로그인하세요`", () => {
    expect(SESSION_EXPIRED_MESSAGE).toBe("다시 로그인하세요");
    expect(errorMessage(err(401, "AUTH_REFRESH_INVALID"))).toBe("다시 로그인하세요");
  });
  it("403/404 계열은 `볼 수 없는 일정입니다`", () => {
    expect(errorMessage(err(403, "FORBIDDEN"))).toBe("볼 수 없는 일정입니다");
    expect(errorMessage(err(404, "SCHEDULE_NOT_FOUND"))).toBe("볼 수 없는 일정입니다");
  });
});

describe("errorMessages: 방어", () => {
  it("모르는 코드는 HTTP 상태로 처리한다(swagger ErrorCode 설명)", () => {
    expect(errorMessage(err(429, "SOMETHING_NEW"))).toBe("잠시 후 다시 시도하세요");
    expect(errorMessage(err(401, "SOMETHING_NEW"))).toBe("다시 로그인하세요");
    expect(errorMessage(err(404, "SOMETHING_NEW"))).toBe("볼 수 없는 일정입니다");
    expect(errorMessage(err(500, "SOMETHING_NEW"))).toMatch(/[가-힣]/);
  });
  it("ApiError가 아닌 값(네트워크 실패 등)도 문구를 돌려준다", () => {
    expect(errorMessage(new TypeError("x"))).toMatch(/[가-힣]/);
    expect(errorMessage(undefined)).toMatch(/[가-힣]/);
    expect(errorMessage(err(0, "NETWORK_ERROR"))).toMatch(/[가-힣]/);
  });
  it("모르는 필드 코드는 기본 문구로 대체한다", () => {
    expect(fieldErrorMessage("x", "NEW_CODE" as never)).toMatch(/[가-힣]/);
  });
});
