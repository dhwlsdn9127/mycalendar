export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
// untilDate null = 무한 반복
export type Recurrence = {
  frequency: RecurrenceFrequency;
  untilDate: string | null;
};
export type Period = {
  allDay: boolean;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
};
export type SchedulePeriod = Period & { recurrence: Recurrence | null };
// 양끝 포함
export type DateRange = { from: string; to: string };

const MS_PER_DAY = 86_400_000;

// Date.UTC는 0~99년을 1900년대로 바꾸므로 setUTCFullYear를 쓴다
function utc(y: number, monthIndex: number, d: number): number {
  return new Date(0).setUTCFullYear(y, monthIndex, d);
}

function parseYmd(s: string): [number, number, number] {
  return [Number(s.slice(0, 4)), Number(s.slice(5, 7)), Number(s.slice(8, 10))];
}

function toDay(s: string): number {
  const [y, m, d] = parseYmd(s);
  return utc(y, m - 1, d) / MS_PER_DAY;
}

function fromDay(n: number): string {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

type Geometry = {
  // k번째 회차 시작일(일수). 그 달·해에 없는 날짜면 null (말일 보정 안 함)
  startDayAt: (k: number) => number | null;
  // 일수 d 이하에서 시작하는 회차 번호의 상한(느슨해도 됨, 호출부가 걸러낸다)
  idx: (d: number) => number;
};

function geometry(startDate: string, frequency: RecurrenceFrequency): Geometry {
  const [y0, m0, d0] = parseYmd(startDate);
  const day0 = toDay(startDate);
  const exact = (ms: number): number | null => {
    const dt = new Date(ms);
    return dt.getUTCDate() === d0 ? ms / MS_PER_DAY : null;
  };
  const monthsOf = (d: number): number => {
    const dt = new Date(d * MS_PER_DAY);
    return dt.getUTCFullYear() * 12 + dt.getUTCMonth() - (y0 * 12 + m0 - 1);
  };
  switch (frequency) {
    case "DAILY":
      return { startDayAt: (k) => day0 + k, idx: (d) => d - day0 };
    case "WEEKLY":
      return {
        startDayAt: (k) => day0 + 7 * k,
        idx: (d) => Math.floor((d - day0) / 7),
      };
    case "MONTHLY":
      return {
        startDayAt: (k) => exact(utc(y0, m0 - 1 + k, d0)),
        idx: monthsOf,
      };
    case "YEARLY":
      return {
        startDayAt: (k) => exact(utc(y0 + k, m0 - 1, d0)),
        idx: (d) => new Date(d * MS_PER_DAY).getUTCFullYear() - y0,
      };
  }
}

function occurrenceAt(
  schedule: SchedulePeriod,
  startDay: number,
  dur: number,
): Period {
  return {
    allDay: schedule.allDay,
    startDate: fromDay(startDay),
    startTime: schedule.startTime,
    endDate: fromDay(startDay + dur),
    endTime: schedule.endTime,
  };
}

function ownPeriod(s: SchedulePeriod): Period {
  return {
    allDay: s.allDay,
    startDate: s.startDate,
    startTime: s.startTime,
    endDate: s.endDate,
    endTime: s.endTime,
  };
}

// 조회 범위와 겹치는 회차를 시작 오름차순으로 돌려준다. 회차 번호를 직접 계산해 범위 안 회차 수만큼만 돈다.
// max개를 채우면 멈춘다(겹침 여부만 볼 때 넓은 범위에서 배열을 만들지 않으려고).
export function expandOccurrences(
  schedule: SchedulePeriod,
  range: DateRange,
  max = Infinity,
): Period[] {
  if (range.from > range.to) return [];
  const { recurrence } = schedule;
  if (recurrence === null) {
    return schedule.startDate <= range.to && schedule.endDate >= range.from
      ? [ownPeriod(schedule)]
      : [];
  }
  const dur = toDay(schedule.endDate) - toDay(schedule.startDate);
  const from = toDay(range.from);
  const upper = toDay(
    recurrence.untilDate !== null && recurrence.untilDate < range.to
      ? recurrence.untilDate
      : range.to,
  );
  const { startDayAt, idx } = geometry(
    schedule.startDate,
    recurrence.frequency,
  );
  const out: Period[] = [];
  for (
    let k = Math.max(0, idx(from - dur)), last = idx(upper);
    k <= last && out.length < max;
    k++
  ) {
    const s = startDayAt(k);
    if (s !== null && s + dur >= from && s <= upper)
      out.push(occurrenceAt(schedule, s, dur));
  }
  return out;
}

// 무한 반복이면 null, 비반복이면 자기 기간. untilDate는 회차 시작에 적용한다.
export function findLastOccurrence(schedule: SchedulePeriod): Period | null {
  const { recurrence } = schedule;
  if (recurrence === null) return ownPeriod(schedule);
  if (recurrence.untilDate === null) return null;
  const dur = toDay(schedule.endDate) - toDay(schedule.startDate);
  const until = toDay(recurrence.untilDate);
  const { startDayAt, idx } = geometry(
    schedule.startDate,
    recurrence.frequency,
  );
  for (let k = idx(until); k > 0; k--) {
    const s = startDayAt(k);
    if (s !== null && s <= until) return occurrenceAt(schedule, s, dur);
  }
  return ownPeriod(schedule); // 첫 회차는 항상 원래 시작일
}
