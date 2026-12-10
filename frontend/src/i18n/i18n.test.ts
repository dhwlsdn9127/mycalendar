import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getLang, intlLocale, setLang, t } from ".";

const SRC = join(__dirname, "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "test" ? [] : walk(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
const dicts = import.meta.glob<{ en: Record<string, string>; ja: Record<string, string> }>(
  "./dict/*.ts",
  { eager: true },
);

afterEach(() => setLang("ko"));

describe("t()", () => {
  it("ko는 원문, en·ja는 사전, 없으면 원문", () => {
    expect(t("언어")).toBe("언어");
    setLang("en");
    expect(t("언어")).toBe("Language");
    expect(t("사전에 없는 문구")).toBe("사전에 없는 문구");
    setLang("ja");
    expect(t("언어")).toBe("言語");
  });

  it("자리표시자를 채운다", () => {
    expect(t("{a}와 {b}", { a: "x", b: 2 })).toBe("x와 2");
  });

  it("선택을 localStorage에 저장하고 html lang·Intl 로케일을 바꾼다", () => {
    setLang("ja");
    expect(localStorage.getItem("mycalendar.lang")).toBe("ja");
    expect(document.documentElement.lang).toBe("ja");
    expect(intlLocale()).toBe("ja-JP");
    expect(getLang()).toBe("ja");
  });
});

describe("사전 완결성", () => {
  const keys = new Set<string>();
  for (const f of walk(SRC)) {
    for (const m of readFileSync(f, "utf8").matchAll(/\bt\(\s*"((?:[^"\\]|\\.)+)"/g)) {
      if (/[가-힣]/.test(m[1])) keys.add(m[1]);
    }
  }
  const all = Object.values(dicts);

  it('코드의 t("한국어")가 en·ja에 모두 있다', () => {
    expect(keys.size).toBeGreaterThan(50);
    for (const lang of ["en", "ja"] as const) {
      const have = new Set(all.flatMap((d) => Object.keys(d[lang])));
      expect([...keys].filter((k) => !have.has(k))).toEqual([]);
    }
  });

  it("번역이 비어 있지 않고 자리표시자가 원문과 같다", () => {
    for (const d of all)
      for (const lang of ["en", "ja"] as const)
        for (const [k, v] of Object.entries(d[lang])) {
          expect(v.trim(), k).not.toBe("");
          const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
          expect(ph(v), k).toBe(ph(k));
        }
  });
});
