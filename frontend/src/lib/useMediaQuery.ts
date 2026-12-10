import { useSyncExternalStore } from "react";

export type Breakpoint = "mobile" | "tablet" | "desktop";

// 브레이크포인트(NFR-08): 모바일 <768px, 태블릿 768~1023px, 데스크톱 ≥1024px.
const TABLET = "(min-width: 768px)";
const DESKTOP = "(min-width: 1024px)";

const supported = () => typeof window !== "undefined" && typeof window.matchMedia === "function";

function subscribe(onChange: () => void) {
  if (!supported()) return () => {};
  const lists = [window.matchMedia(TABLET), window.matchMedia(DESKTOP)];
  lists.forEach((l) => l.addEventListener("change", onChange));
  return () => lists.forEach((l) => l.removeEventListener("change", onChange));
}

function snapshot(): Breakpoint {
  if (!supported()) return "desktop"; // jsdom 등
  if (window.matchMedia(DESKTOP).matches) return "desktop";
  return window.matchMedia(TABLET).matches ? "tablet" : "mobile";
}

export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribe, snapshot, () => "desktop");
}
