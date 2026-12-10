import { http, HttpResponse } from "msw";
import { server } from "./server";
import { API_BASE, errorBody } from "./fixtures";

export interface CategoryFx {
  categoryId: number;
  name: string;
  isDefault: boolean;
  scheduleCount: number;
}

export const DEFAULT_CATEGORY: CategoryFx = {
  categoryId: 1,
  name: "기본",
  isDefault: true,
  scheduleCount: 5,
};
export const WORK_CATEGORY: CategoryFx = {
  categoryId: 7,
  name: "업무",
  isDefault: false,
  scheduleCount: 12,
};

/** 상태를 가진 카테고리 서버. post는 받은 본문을 기록한다. */
export function mockCategoryServer(
  initial: CategoryFx[] = [DEFAULT_CATEGORY, WORK_CATEGORY],
  opts: { postError?: { status: number; code: string; fields?: Record<string, string> } } = {},
) {
  const state = { items: [...initial], posted: [] as unknown[], listCalls: 0 };
  server.use(
    http.get(`${API_BASE}/v1/categories`, () => {
      state.listCalls++;
      return HttpResponse.json({ items: state.items });
    }),
    http.post(`${API_BASE}/v1/categories`, async ({ request }) => {
      const body = (await request.json()) as { name: string };
      state.posted.push(body);
      if (opts.postError) {
        const { status, code, fields } = opts.postError;
        return HttpResponse.json(errorBody(code, fields as never), { status });
      }
      const created = {
        categoryId: 100 + state.items.length,
        name: body.name,
        isDefault: false,
        scheduleCount: 0,
      };
      state.items.push(created);
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  return state;
}
