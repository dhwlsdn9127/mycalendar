import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// FE-05·06 정적 규칙: PR-26(일정 날짜 문자열을 Date로 바꾸지 않는다), FullCalendar는 CalendarView 한 파일에서만 import.
const SRC = __dirname;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "test" ? [] : walk(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rel = (p: string) => relative(SRC, p).split(sep).join("/");
const files = walk(SRC);
const src = (f: string) => strip(readFileSync(f, "utf8"));

/** 인자 있는 new Date(x)·Date.parse·Date.UTC를 허용하는 파일(명시한 예외만). */
// CalendarPage: 날짜 문자열을 Date.UTC로 만들어 timeZone:"UTC"로만 포맷한다(제목 다국어 표시, 시간대 변환 없음).
const DATE_CONSTRUCTION_ALLOWED: string[] = ["pages/CalendarPage.tsx"];

describe("캘린더 정적 규칙 (PR-26, FE-05)", () => {
  it("인자를 받는 new Date(...)·Date.parse·Date.UTC가 없다(허용 예외 제외)", () => {
    const bad = files
      .filter((f) => !DATE_CONSTRUCTION_ALLOWED.includes(rel(f)))
      .filter((f) => /new\s+Date\s*\(\s*[^)\s]|Date\s*\.\s*(parse|UTC)\s*\(/.test(src(f)))
      .map(rel);
    expect(bad).toEqual([]);
  });

  it("@fullcalendar import는 features/calendar/CalendarView.tsx 한 파일에만 있다", () => {
    const users = files.filter((f) => /@fullcalendar\//.test(src(f))).map(rel);
    expect(users).toEqual(["features/calendar/CalendarView.tsx"]);
  });

  it("calendarAdapter.ts는 Date를 전혀 쓰지 않는다(시간대 독립)", () => {
    const f = files.find((x) => rel(x) === "features/calendar/calendarAdapter.ts");
    expect(f, "calendarAdapter.ts가 있어야 한다").toBeDefined();
    expect(src(f!)).not.toMatch(/\bDate\b|Intl\.DateTimeFormat|toLocale/);
  });

  it("ScheduleFormModal.tsx는 Date로 변환하지 않는다", () => {
    const f = files.find((x) => rel(x) === "features/schedules/ScheduleFormModal.tsx");
    expect(f, "ScheduleFormModal.tsx가 있어야 한다").toBeDefined();
    expect(src(f!)).not.toMatch(/\bnew\s+Date\b|Date\s*\.\s*(parse|UTC)/);
  });
});
