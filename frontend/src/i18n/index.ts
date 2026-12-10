// 다국어(ko/en/ja). 한국어 원문 자체가 키다: t("캘린더"). ko는 원문 그대로, en·ja는 dict/*.ts에서 찾고 없으면 원문.
// 값에 변수가 있으면 "{name}" 자리표시자를 쓴다: t("{name} 사용자 메뉴", { name }).
import { useSyncExternalStore } from "react";

export type Lang = "ko" | "en" | "ja";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "ko", label: "한국어" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
];

type Dict = Record<string, string>;
const dicts: Record<"en" | "ja", Dict> = { en: {}, ja: {} };
const parts = import.meta.glob<{ en: Dict; ja: Dict }>("./dict/*.ts", { eager: true });
for (const p of Object.values(parts)) {
  Object.assign(dicts.en, p.en);
  Object.assign(dicts.ja, p.ja);
}

const STORAGE_KEY = "mycalendar.lang";
const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.code === v);

// 처음 방문은 ko(기존 동작). 선택은 localStorage에 남긴다.
let lang: Lang = ((): Lang => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isLang(saved) ? saved : "ko";
  } catch {
    return "ko";
  }
})();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = lang;

export const getLang = () => lang;

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // 저장소를 못 써도 이번 세션 동안은 바뀐다.
  }
  document.documentElement.lang = next;
  listeners.forEach((l) => l());
}

export function t(text: string, params?: Record<string, string | number>): string {
  const s = lang === "ko" ? text : (dicts[lang][text] ?? text);
  return params ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? "")) : s;
}

/** 언어가 바뀌면 다시 그려야 하는 곳에서 쓴다. */
export function useLang(): Lang {
  return useSyncExternalStore((cb) => (listeners.add(cb), () => listeners.delete(cb)), getLang);
}

/** 날짜·시간 표시용 BCP 47 태그. */
export const intlLocale = (): string => ({ ko: "ko-KR", en: "en-US", ja: "ja-JP" })[lang];
