import { http, HttpResponse } from "msw";
import { server } from "./server";
import { API_BASE, errorBody } from "./fixtures";
import { mockCategoryServer, type CategoryFx } from "./categories";

type Fail = { status: number; code: string; fields?: Record<string, string> };

/**
 * mockCategoryServer 위에 PATCH/DELETE(FE-14)를 얹는다. 서버처럼 중복 이름을 409로 거부하고,
 * 삭제하면 일정 수를 '기본'으로 합산한다. 받은 본문·호출을 기록한다.
 */
export function mockCategoryManageServer(
  initial?: CategoryFx[],
  opts: { patchError?: Fail; deleteError?: Fail } = {},
) {
  const state = Object.assign(mockCategoryServer(initial), {
    patched: [] as { id: number; name: string }[],
    deleted: [] as number[],
  });
  const fail = (f: Fail) =>
    HttpResponse.json(errorBody(f.code, f.fields as never), { status: f.status });
  server.use(
    http.patch(`${API_BASE}/v1/categories/:id`, async ({ params, request }) => {
      const body = (await request.json()) as { name: string };
      const id = Number(params.id);
      state.patched.push({ id, name: body.name });
      if (opts.patchError) return fail(opts.patchError);
      if (state.items.some((c) => c.categoryId !== id && c.name === body.name))
        return fail({ status: 409, code: "CATEGORY_NAME_TAKEN" });
      state.items = state.items.map((c) => (c.categoryId === id ? { ...c, name: body.name } : c));
      return HttpResponse.json(state.items.find((c) => c.categoryId === id));
    }),
    http.delete(`${API_BASE}/v1/categories/:id`, ({ params }) => {
      const id = Number(params.id);
      state.deleted.push(id);
      if (opts.deleteError) return fail(opts.deleteError);
      const gone = state.items.find((c) => c.categoryId === id);
      state.items = state.items
        .filter((c) => c.categoryId !== id)
        .map((c) =>
          c.isDefault ? { ...c, scheduleCount: c.scheduleCount + (gone?.scheduleCount ?? 0) } : c,
        );
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return state;
}
