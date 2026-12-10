import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "../../api/categories";
import { queryKeys } from "../../api/queryKeys";

/** 내 카테고리 목록. 배열 순번이 곧 카테고리 색 순번이다(BR-24). */
export const useCategories = () =>
  useQuery({ queryKey: queryKeys.categories(), queryFn: listCategories });

export function useCreateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createCategory(name.trim()),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories() }),
  });
}

const invalidate = (qc: ReturnType<typeof useQueryClient>, keys: string[]) =>
  Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));

export function useUpdateCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => updateCategory(id, name.trim()),
    // 일정 카드의 카테고리 이름·아이콘도 바뀐다.
    onSuccess: () => invalidate(qc, ["categories", "schedules", "occurrences"]),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteCategory,
    // 실패(404 등)에도 목록을 다시 맞춘다. 일정은 '기본'으로, 공유 범위도 바뀐다(BR-16).
    onSettled: () => invalidate(qc, ["categories", "schedules", "occurrences", "shareRequests"]),
  });
}
