import { useQuery } from "@tanstack/react-query";
import { listOccurrences } from "../../api/schedules";
import { queryKeys } from "../../api/queryKeys";
import type { LocalDate } from "../../api/types";

/** 화면 범위(from~to, 서버 상한 62일) 그대로 조회한다. 범위 밖 회차는 클라이언트가 계산하지 않는다(BR-12). */
export const useOccurrences = (from: LocalDate | null, to: LocalDate | null) =>
  useQuery({
    queryKey: queryKeys.occurrences(from ?? "", to ?? ""),
    queryFn: () => listOccurrences(from!, to!),
    enabled: from !== null && to !== null,
  });
