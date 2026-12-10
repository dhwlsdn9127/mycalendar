// 캘린더 체크박스 필터(FR-22, BR-23). 받은 회차를 클라이언트에서 거르는 순수 함수라 서버 재요청이 없다.
import type { Occurrence } from "../../api/types";

/** 체크 해제된 항목의 id. 비어 있으면 전체 선택(BR-23)이며, 새로 생긴 카테고리·제공자도 처음엔 선택 상태다. */
export interface HiddenSets {
  categoryIds: ReadonlySet<number>;
  providerIds: ReadonlySet<number>;
}

/** 내 일정은 카테고리, 공유받은 일정은 제공자 기준으로 거른다(공유 일정의 categoryId는 제공자 것이라 비교하지 않는다). */
export const filterOccurrences = (
  occurrences: readonly Occurrence[],
  hidden: HiddenSets,
): Occurrence[] =>
  occurrences.filter((o) =>
    o.providerId === null
      ? !hidden.categoryIds.has(o.categoryId)
      : !hidden.providerIds.has(o.providerId),
  );

export function toggleId(set: ReadonlySet<number>, id: number): Set<number> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}
