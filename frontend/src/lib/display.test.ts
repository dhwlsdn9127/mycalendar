import { describe, expect, it } from "vitest";
import {
  CATEGORY_PALETTE,
  PROVIDER_PALETTE,
  categoryColor,
  categoryInitial,
  providerColor,
} from "./display";

describe("categoryInitial (BR-24)", () => {
  it("영문은 대문자 첫 글자", () => {
    expect(categoryInitial("work")).toBe("W");
    expect(categoryInitial("study")).toBe("S");
    expect(categoryInitial("Work")).toBe("W");
  });
  it("앞 공백을 제거한 첫 문자", () => {
    expect(categoryInitial(" 업무")).toBe("업");
    expect(categoryInitial("   work")).toBe("W");
  });
  it("업무·업무보고는 같은 글자", () => {
    expect(categoryInitial("업무")).toBe("업");
    expect(categoryInitial("업무보고")).toBe("업");
  });
  it("이모지(서러게이트 쌍, ZWJ 이전 한 코드 포인트)로 시작해도 깨지지 않는다", () => {
    const r = categoryInitial("😀운동");
    expect(r).toBe("😀");
    expect([...r]).toHaveLength(1);
  });
});

describe("팔레트 (9-style 3.2, 3.3)", () => {
  it("카테고리 팔레트는 12색이고 서로 다르며 9-style 값과 같다", () => {
    expect([...CATEGORY_PALETTE].map((c) => c.toLowerCase())).toEqual([
      "#ba8ef4",
      "#e4617a",
      "#e0744e",
      "#d9a400",
      "#3fa66b",
      "#1fa3a3",
      "#3d7ff0",
      "#4b55c9",
      "#b4469a",
      "#9a6b4a",
      "#8aa63a",
      "#7a8794",
    ]);
    expect(new Set(CATEGORY_PALETTE).size).toBe(12);
  });
  it("제공자 팔레트는 6색이고 9-style 값과 같다", () => {
    expect([...PROVIDER_PALETTE].map((c) => c.toLowerCase())).toEqual([
      "#0b7285",
      "#a61e4d",
      "#5f3dc4",
      "#2b8a3e",
      "#e8590c",
      "#364fc7",
    ]);
  });
  it("카테고리 색은 순번대로 배정되고 13번째부터 순환한다", () => {
    for (let i = 0; i < 12; i++) expect(categoryColor(i)).toBe(CATEGORY_PALETTE[i]);
    expect(categoryColor(12)).toBe(CATEGORY_PALETTE[0]);
    expect(categoryColor(13)).toBe(CATEGORY_PALETTE[1]);
    expect(categoryColor(25)).toBe(CATEGORY_PALETTE[1]);
  });
  it("같은 글자라도 순번이 다르면 색이 다르다 (SC-03 1c)", () => {
    expect(categoryInitial("업무")).toBe(categoryInitial("업무보고"));
    expect(categoryColor(1)).not.toBe(categoryColor(2));
  });
  it("제공자 색은 6색 순환", () => {
    for (let i = 0; i < 6; i++) expect(providerColor(i)).toBe(PROVIDER_PALETTE[i]);
    expect(providerColor(6)).toBe(PROVIDER_PALETTE[0]);
    expect(providerColor(7)).toBe(PROVIDER_PALETTE[1]);
  });
});

describe("경계값", () => {
  it("빈 이름은 빈 문자열, 음수 순번도 팔레트 안에서 순환", () => {
    expect(categoryInitial("   ")).toBe("");
    expect(categoryColor(-1)).toBe(CATEGORY_PALETTE[11]);
    expect(providerColor(-1)).toBe(PROVIDER_PALETTE[5]);
  });
});
