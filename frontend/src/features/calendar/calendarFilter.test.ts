import { describe, expect, it } from "vitest";
import { occ } from "../../test/schedules";
import { occurrencesToEvents, occurrencePrefix, type ColorIndex } from "./calendarAdapter";
import { categoryColor, providerColor } from "../../lib/display";
import { filterOccurrences, toggleId, type HiddenSets } from "./occurrenceFilter";

const none: HiddenSets = { categoryIds: new Set(), providerIds: new Set() };
const mine = (id: number, categoryId: number) => occ({ scheduleId: id, categoryId });
const shared = (id: number, providerId: number, categoryId = 1) =>
  occ({ scheduleId: id, categoryId, providerId, providerName: `P${providerId}` });
const ids = (l: { scheduleId: number }[]) => l.map((o) => o.scheduleId);

describe("filterOccurrences (FR-22, BR-23)", () => {
  const all = [mine(1, 1), mine(2, 7), shared(3, 2), shared(4, 3)];

  it("아무것도 해제하지 않으면 전부 보인다(처음 전체 선택)", () => {
    expect(ids(filterOccurrences(all, none))).toEqual([1, 2, 3, 4]);
  });

  it("카테고리를 해제하면 그 카테고리의 내 일정만 숨는다", () => {
    const r = filterOccurrences(all, { ...none, categoryIds: new Set([7]) });
    expect(ids(r)).toEqual([1, 3, 4]);
  });

  it("제공자를 해제하면 그 제공자의 일정만 숨는다", () => {
    const r = filterOccurrences(all, { ...none, providerIds: new Set([3]) });
    expect(ids(r)).toEqual([1, 2, 3]);
  });

  it("공유 일정은 categoryId가 같아도 카테고리 해제의 영향을 받지 않는다", () => {
    const r = filterOccurrences(all, { ...none, categoryIds: new Set([1]) });
    expect(ids(r)).toEqual([2, 3, 4]);
  });

  it("모두 해제하면 아무것도 보이지 않는다(4a)", () => {
    const hidden = { categoryIds: new Set([1, 7]), providerIds: new Set([2, 3]) };
    expect(filterOccurrences(all, hidden)).toEqual([]);
  });

  it("입력을 변경하지 않고, 모르는 id가 해제 목록에 있어도 안전하다", () => {
    const copy = [...all];
    expect(filterOccurrences(all, { ...none, categoryIds: new Set([999]) })).toHaveLength(4);
    expect(all).toEqual(copy);
    expect(filterOccurrences([], none)).toEqual([]);
  });
});

describe("toggleId", () => {
  it("없으면 추가하고 있으면 제거하며 원본은 바꾸지 않는다", () => {
    const a = new Set([1]);
    const b = toggleId(a, 2);
    expect([...b].sort()).toEqual([1, 2]);
    expect([...a]).toEqual([1]);
    expect([...toggleId(b, 1)]).toEqual([2]);
  });
});

describe("표시 구분 (BR-24, BR-17, Q-28)", () => {
  const ix: ColorIndex = {
    categories: new Map([
      [1, 0],
      [7, 1],
    ]),
    providers: new Map([[2, 3]]),
  };

  it("내 일정 앞머리는 [첫 글자], 영문은 대문자, 공유 일정은 제공자 이름", () => {
    expect(occurrencePrefix(occ({ categoryName: "업무" }))).toBe("[업]");
    expect(occurrencePrefix(occ({ categoryName: "study" }))).toBe("[S]");
    expect(occurrencePrefix(shared(1, 2))).toBe("P2");
    expect(occurrencePrefix(occ({ providerId: 2, providerName: null }))).toBe("");
  });

  it("내 일정은 카테고리 색, 공유 일정은 제공자 색 클래스를 갖는다", () => {
    const [m, s] = occurrencesToEvents([mine(1, 7), shared(2, 2)], ix);
    expect(m!.color).toBe(categoryColor(1));
    expect(m!.className).toBeUndefined();
    expect(s!.color).toBeUndefined();
    expect(s!.className).toBe("mc-shared mc-provider-3");
  });

  it("순번을 모르는 카테고리는 기본 색, 모르는 제공자는 0번 색", () => {
    const [m, s] = occurrencesToEvents([mine(1, 99), shared(2, 55)], ix);
    expect(m!.color).toBeUndefined();
    expect(s!.className).toBe("mc-shared mc-provider-0");
  });

  it("colorIndex가 없으면 색 정보를 붙이지 않는다", () => {
    const [m] = occurrencesToEvents([mine(1, 1)]);
    expect(m).not.toHaveProperty("color");
  });

  it("제공자 색은 6색 순환이다", () => {
    const [s] = occurrencesToEvents([shared(1, 2)], { ...ix, providers: new Map([[2, 7]]) });
    expect(s!.className).toBe("mc-shared mc-provider-1");
    expect(providerColor(7)).toBe(providerColor(1));
  });

  it("반복 일정은 isRecurring을 보존한다(막대에 r 표시용)", () => {
    const [e] = occurrencesToEvents([occ({ isRecurring: true })], ix);
    expect(e!.extendedProps.occurrence.isRecurring).toBe(true);
  });
});
