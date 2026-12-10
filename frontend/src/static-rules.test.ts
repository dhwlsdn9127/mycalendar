import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "test" ? [] : walk(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

// 주석 제거(오탐 방지): 문자열 안의 // 는 드물어 단순 처리한다.
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rel = (p: string) => relative(SRC, p).split(sep).join("/");
const files = walk(SRC);

function offenders(re: RegExp, allowed: string) {
  return files
    .filter((f) => rel(f) !== allowed && re.test(strip(readFileSync(f, "utf8"))))
    .map(rel);
}

describe("정적 규칙", () => {
  it("소스 파일이 스캔된다", () => expect(files.length).toBeGreaterThan(5));

  it("api/client.ts 외에는 fetch를 직접 호출하지 않는다", () => {
    expect(
      offenders(/(?<![\w.])fetch\s*\(|window\.fetch|globalThis\.fetch/, "api/client.ts"),
    ).toEqual([]);
  });

  it("lib/logger.ts 외에는 console.을 호출하지 않는다", () => {
    expect(offenders(/\bconsole\s*\./, "lib/logger.ts")).toEqual([]);
  });

  it("AT를 웹 스토리지·쿠키에 쓰는 코드가 없다", () => {
    expect(
      offenders(/(localStorage|sessionStorage)\s*\.\s*setItem|document\.cookie\s*=/, ""),
    ).toEqual([]);
  });
});
