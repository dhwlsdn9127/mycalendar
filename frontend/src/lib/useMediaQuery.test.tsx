import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { resetViewport, setViewport } from "../test/viewport";
import { useBreakpoint } from "./useMediaQuery";

afterEach(resetViewport);

describe("useBreakpoint (NFR-08: <768 모바일, 768~1023 태블릿, ≥1024 데스크톱)", () => {
  it.each([
    [360, "mobile"],
    [767, "mobile"],
    [768, "tablet"],
    [1023, "tablet"],
    [1024, "desktop"],
    [1440, "desktop"],
  ] as const)("%ipx → %s", (w, expected) => {
    setViewport(w);
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe(expected);
  });

  it("너비가 바뀌면 다시 렌더해 값이 바뀐다", () => {
    setViewport(1440);
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe("desktop");
    setViewport(800);
    expect(result.current).toBe("tablet");
    setViewport(360);
    expect(result.current).toBe("mobile");
    setViewport(1024);
    expect(result.current).toBe("desktop");
  });

  it("언마운트 후에는 변경을 구독하지 않는다", () => {
    setViewport(1440);
    const { result, unmount } = renderHook(() => useBreakpoint());
    unmount();
    act(() => setViewport(360));
    expect(result.current).toBe("desktop");
  });

  it("matchMedia가 없는 환경(jsdom 기본)에서는 데스크톱으로 본다", () => {
    resetViewport();
    const { result } = renderHook(() => useBreakpoint());
    expect(result.current).toBe("desktop");
  });
});
