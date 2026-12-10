import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  approveShareRequest,
  cancelShareRequest,
  createShareRequest,
  listShareRequests,
  rejectShareRequest,
  stopSharing,
  unsubscribe,
} from "../../api/shareRequests";
import { queryKeys } from "../../api/queryKeys";
import type { ShareBox } from "../../api/types";

export const useShareRequests = (box: ShareBox) =>
  useQuery({ queryKey: queryKeys.shareRequests(box), queryFn: () => listShareRequests(box) });

/** 내비 배지용: 받은 요청 중 '요청됨' 건수. 받은 요청 쿼리를 공유한다. */
export function useReceivedRequestedCount(): number {
  const { data } = useQuery({
    queryKey: queryKeys.shareRequests("received"),
    queryFn: () => listShareRequests("received"),
    select: (items) => items.filter((r) => r.status === "REQUESTED").length,
  });
  return data ?? 0;
}

/** 승인된 보낸 요청의 제공자 목록(필터용). userId 오름차순으로 순서가 안정적이다. */
export function useApprovedProviders(): {
  providers: { id: number; name: string }[];
  isLoading: boolean;
  isError: boolean;
} {
  const { data, isLoading, isError } = useShareRequests("sent");
  const providers = useMemo(() => {
    const byId = new Map<number, string>();
    for (const r of data ?? [])
      if (r.status === "APPROVED") byId.set(r.provider.userId, r.provider.name);
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.id - b.id);
  }, [data]);
  return { providers, isLoading, isError };
}

// 성공·실패(SHARE_INVALID_STATE 포함) 모두 목록을 다시 불러온다.
function useShareMutation<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: ["shareRequests"] }),
  });
}

export const useCreateShareRequest = () => useShareMutation(createShareRequest);
export const useApproveShareRequest = () =>
  useShareMutation(({ id, categoryIds }: { id: number; categoryIds: number[] }) =>
    approveShareRequest(id, categoryIds),
  );
export const useRejectShareRequest = () => useShareMutation(rejectShareRequest);
export const useStopSharing = () => useShareMutation(stopSharing);
export const useUnsubscribe = () => useShareMutation(unsubscribe);
export const useCancelShareRequest = () => useShareMutation(cancelShareRequest);
