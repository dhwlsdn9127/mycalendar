// 표시 규칙(BR-24, BR-17, Q-28). 색 값은 docs/9-style.md 3.2·3.3절과 styles/tokens.css가 원본이다.

/** 내 카테고리 12색 바탕(9-style 3.2). */
export const CATEGORY_PALETTE = [
  "#ba8ef4",
  "#e4617a",
  "#e0744e",
  "#d9a400",
  "#3fa66b",
  "#1fa3a3",
  "#3d7ff0",
  "#4b55c9",
  "#b4469a",
  "#9a6b4a",
  "#8aa63a",
  "#7a8794",
] as const;

const DARK = "#1f1f1f";
const LIGHT = "#ffffff";
/** CATEGORY_PALETTE와 같은 순서의 글자색(대비 4.5:1 이상): 남색·자주·갈색만 흰 글자. */
export const CATEGORY_TEXT_PALETTE = [
  DARK,
  DARK,
  DARK,
  DARK,
  DARK,
  DARK,
  DARK,
  LIGHT,
  LIGHT,
  LIGHT,
  DARK,
  DARK,
] as const;

/** 공유 제공자 6색(9-style 3.3). */
export const PROVIDER_PALETTE = [
  "#0b7285",
  "#a61e4d",
  "#5f3dc4",
  "#2b8a3e",
  "#e8590c",
  "#364fc7",
] as const;

const cycle = <T>(list: readonly T[], index: number): T =>
  list[((Math.trunc(index) % list.length) + list.length) % list.length];

/** 공백 제거 후 첫 문자(코드 포인트 단위). 영문 소문자는 대문자로. 빈 이름은 "". */
export function categoryInitial(name: string): string {
  const first = [...name.trim()][0] ?? "";
  return /^[a-z]$/.test(first) ? first.toUpperCase() : first;
}

/** index = 내 카테고리 목록 순번(0부터). 12 초과 시 순환. */
export const categoryColor = (index: number): string => cycle(CATEGORY_PALETTE, index);
export const categoryTextColor = (index: number): string => cycle(CATEGORY_TEXT_PALETTE, index);

/** index = 제공자 목록 순번(0부터). 6 초과 시 순환. */
export const providerColor = (index: number): string => cycle(PROVIDER_PALETTE, index);
