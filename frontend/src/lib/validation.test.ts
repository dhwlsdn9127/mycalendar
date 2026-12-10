import { describe, expect, it } from "vitest";
import { checkLoginId, checkPassword, checkUserName, length } from "./validation";

describe("validation (NFR-07, swagger 기준)", () => {
  it.each([
    ["abcd", null],
    ["a".repeat(20), null],
    ["a_1_", null],
    ["  minsu01  ", null], // 앞뒤 공백 제거
    ["", "REQUIRED"],
    ["   ", "REQUIRED"],
    ["abc", "TOO_SHORT"],
    ["a".repeat(21), "TOO_LONG"],
    ["Minsu01", "INVALID_FORMAT"], // 대문자 거부
    ["min-su", "INVALID_FORMAT"],
    ["민수민수", "INVALID_FORMAT"],
  ])("로그인ID %j → %s", (v, want) => expect(checkLoginId(v)).toBe(want));

  it.each([
    ["abcdefg1", null],
    ["a1" + "x".repeat(62), null], // 64자
    ["", "REQUIRED"],
    ["abc1234", "TOO_SHORT"], // 7자
    ["a1" + "x".repeat(63), "TOO_LONG"], // 65자
    ["abcdefgh", "INVALID_FORMAT"], // 숫자 없음
    ["12345678", "INVALID_FORMAT"], // 영문 없음
  ])("비밀번호 %j → %s", (v, want) => expect(checkPassword(v)).toBe(want));

  it("비밀번호는 앞뒤 공백을 제거하지 않는다", () => {
    expect(checkPassword("abc1234 ")).toBeNull(); // 공백 포함 8자
  });

  it.each([
    ["민", null],
    ["가".repeat(30), null],
    ["  민수  ", null],
    ["", "REQUIRED"],
    ["   ", "REQUIRED"],
    ["가".repeat(31), "TOO_LONG"],
  ])("이름 %j → %s", (v, want) => expect(checkUserName(v)).toBe(want));

  it("길이는 코드 포인트 기준이다(이모지 1자)", () => {
    expect(length("😀😀")).toBe(2);
    expect(checkUserName("😀".repeat(30))).toBeNull();
  });
});
