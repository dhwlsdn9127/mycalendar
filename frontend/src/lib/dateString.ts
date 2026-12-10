// 일정 날짜(YYYY-MM-DD, KST)를 Date 없이 다루는 문자열·정수 연산(PR-26). 브라우저 시간대에 영향받지 않는다.

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 1970-01-01부터의 일수 ↔ 그레고리력 날짜(Howard Hinnant의 civil 알고리즘). */
function toDays(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function fromDays(z0: number): [number, number, number] {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const format = ([y, m, d]: [number, number, number]) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

export function parseDate(s: string): [number, number, number] | null {
  const match = PATTERN.exec(s);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return format(fromDays(toDays(y, m, d))) === s ? [y, m, d] : null; // 2월 30일 같은 값 거부
}

export const isValidDate = (s: string) => parseDate(s) !== null;

const need = (s: string) => {
  const p = parseDate(s);
  if (!p) throw new RangeError(`invalid date: ${s}`);
  return p;
};

export const addDays = (s: string, n: number) => format(fromDays(toDays(...need(s)) + n));

/** 일(day)은 그 달의 말일로 맞춘다. */
export function addMonths(s: string, n: number): string {
  const [y, m, d] = need(s);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const last = fromDays(toDays(nm === 12 ? ny + 1 : ny, nm === 12 ? 1 : nm + 1, 1) - 1)[2];
  return format([ny, nm, Math.min(d, last)]);
}

export const startOfMonth = (s: string) => s.slice(0, 8) + "01";

/** 0 = 일요일. */
export const weekday = (s: string) => (((toDays(...need(s)) + 4) % 7) + 7) % 7;

export const startOfWeek = (s: string) => addDays(s, -weekday(s));

/** 두 날짜 사이 일수(b - a). */
export const diffDays = (a: string, b: string) => toDays(...need(b)) - toDays(...need(a));

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export const weekdayLabel = (s: string) => WEEKDAYS[weekday(s)]!;

/** 지금 KST 날짜. (일정 문자열이 아니라 현재 시각에서만 Date를 쓴다.) */
export const todayKst = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
