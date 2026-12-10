import { http, HttpResponse, delay } from "msw";
import { API_BASE, errorBody } from "./fixtures";
import { mockCategoryServer, DEFAULT_CATEGORY, WORK_CATEGORY } from "./categories";
import { server } from "./server";
import type { mockShareServer } from "./shareRequests";

export const FAMILY_CATEGORY = { categoryId: 8, name: "가족", isDefault: false, scheduleCount: 2 };
export const MY_CATEGORIES = [DEFAULT_CATEGORY, WORK_CATEGORY, FAMILY_CATEGORY];

type Fail = { status: number; code: string };

/** 승인 POST 핸들러(mockShareServer 뒤에 호출). 성공 시 목록 상태를 APPROVED+공유 카테고리로 바꾼다. */
export function mockApprove(
  share: ReturnType<typeof mockShareServer>,
  opts: {
    error?: Fail;
    delayMs?: number;
    categories?: typeof MY_CATEGORIES;
    categoryError?: boolean;
  } = {},
) {
  const cats = opts.categories ?? MY_CATEGORIES;
  const cat = mockCategoryServer(cats);
  if (opts.categoryError)
    server.use(
      http.get(`${API_BASE}/v1/categories`, () =>
        HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 }),
      ),
    );
  const approve = { bodies: [] as { categoryIds: number[] }[] };
  server.use(
    http.post(`${API_BASE}/v1/share-requests/:id/approve`, async ({ params, request }) => {
      const body = (await request.json()) as { categoryIds: number[] };
      approve.bodies.push(body);
      if (opts.delayMs) await delay(opts.delayMs);
      if (opts.error)
        return HttpResponse.json(errorBody(opts.error.code), { status: opts.error.status });
      share.received = share.received.map((r) =>
        String(r.shareRequestId) === params.id
          ? {
              ...r,
              status: "APPROVED",
              sharedCategories: cats
                .filter((c) => body.categoryIds.includes(c.categoryId))
                .map((c) => ({ categoryId: c.categoryId, name: c.name })),
            }
          : r,
      );
      return HttpResponse.json(share.received.find((r) => String(r.shareRequestId) === params.id));
    }),
  );
  return { ...approve, cat };
}
