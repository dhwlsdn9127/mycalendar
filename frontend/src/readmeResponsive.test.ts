import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("README (FE-12 완료 조건)", () => {
  it("PRD 6.2 축소 순서 (2) 적용 여부를 적었다", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(readme).toMatch(/6\.2[^\n]*\(2\)[^\n]*(적용하지 않았다|적용했다)/);
  });
});
