import { act } from "@testing-library/react";

type Listener = (e: { matches: boolean; media: string }) => void;
interface Entry {
  query: string;
  listeners: Set<Listener>;
  last: boolean;
}

let vpInstalled = false;
let width = 1440;
let entries: Entry[] = [];

/** min-width / max-width(and로 연결)만 해석한다. 나머지 조건은 true. */
function evaluate(query: string, w: number): boolean {
  return query
    .split(/\band\b/i)
    .map((p) => p.trim())
    .every((part) => {
      const m = /\(\s*(min|max)-width\s*:\s*([\d.]+)px\s*\)/i.exec(part);
      if (!m) return true;
      const px = Number(m[2]);
      return m[1]!.toLowerCase() === "min" ? w >= px : w <= px;
    });
}

function install() {
  window.matchMedia = ((query: string) => {
    const entry: Entry = { query, listeners: new Set(), last: evaluate(query, width) };
    entries.push(entry);
    const mql = {
      media: query,
      get matches() {
        return evaluate(query, width);
      },
      onchange: null,
      addEventListener: (_: string, l: Listener) => entry.listeners.add(l),
      removeEventListener: (_: string, l: Listener) => entry.listeners.delete(l),
      addListener: (l: Listener) => entry.listeners.add(l),
      removeListener: (l: Listener) => entry.listeners.delete(l),
      dispatchEvent: () => true,
    };
    return mql as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

/** 뷰포트 너비를 정하고 matchMedia 목을 설치한다. 이미 구독 중인 쿼리에는 변경을 알린다(act 안). */
export function setViewport(w: number) {
  width = w;
  window.innerWidth = w;
  if (!vpInstalled) install();
  vpInstalled = true;
  act(() => {
    for (const e of entries) {
      const now = evaluate(e.query, w);
      if (now !== e.last) {
        e.last = now;
        e.listeners.forEach((l) => l({ matches: now, media: e.query }));
      }
    }
  });
}

export const setMobile = () => setViewport(360);
export const setTablet = () => setViewport(768);
export const setDesktop = () => setViewport(1440);

/** matchMedia를 제거해 jsdom 기본 상태로 되돌린다. afterEach에서 호출한다. */
export function resetViewport() {
  entries = [];
  width = 1440;
  vpInstalled = false;
  // jsdom에는 matchMedia가 없다.
  delete (window as unknown as { matchMedia?: unknown }).matchMedia;
}
