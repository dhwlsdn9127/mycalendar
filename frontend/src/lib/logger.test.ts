import { afterEach, describe, expect, it, vi } from "vitest";

const METHODS = ["debug", "info", "warn", "error", "log"] as const;

async function loadLogger(dev: boolean) {
  vi.resetModules();
  vi.stubEnv("DEV", dev);
  return import("./logger");
}

afterEach(() => vi.unstubAllEnvs());

describe("lib/logger", () => {
  it("DEV가 false면 어떤 console 메서드도 호출하지 않는다", async () => {
    const spies = METHODS.map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const mod = await loadLogger(false);
    const logger = mod.logger as unknown as Record<string, (...a: unknown[]) => void>;
    for (const fn of Object.values(logger)) if (typeof fn === "function") fn("x", { a: 1 });
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });

  it("DEV가 true면 console로 출력한다", async () => {
    const spies = METHODS.map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const mod = await loadLogger(true);
    const logger = mod.logger as unknown as Record<string, (...a: unknown[]) => void>;
    for (const fn of Object.values(logger)) if (typeof fn === "function") fn("x");
    expect(spies.some((s) => s.mock.calls.length > 0)).toBe(true);
  });
});
