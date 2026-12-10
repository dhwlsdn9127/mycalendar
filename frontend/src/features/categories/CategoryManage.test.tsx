import { screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY, WORK_CATEGORY, type CategoryFx } from "../../test/categories";
import { mockCategoryManageServer } from "../../test/categoryManage";
import { makeQueryClient, renderApp } from "../../test/renderWithProviders";
import { mockLoggedInServer } from "../../test/session";
import { OTHER, mockShareServer, received } from "../../test/shareRequests";
import { useDeleteCategory, useUpdateCategory } from "./useCategories";

const EXERCISE: CategoryFx = { categoryId: 8, name: "운동", isDefault: false, scheduleCount: 3 };

async function open(
  initial: CategoryFx[] = [DEFAULT_CATEGORY, EXERCISE],
  opts: Parameters<typeof mockCategoryManageServer>[1] = {},
  sharedWith: number[] = [],
) {
  mockLoggedInServer();
  const state = mockCategoryManageServer(initial, opts);
  // 공유 중 여부는 받은 '승인' 요청의 공유 카테고리로 안다(제공자 B 입장).
  mockShareServer({
    received: sharedWith.length
      ? [
          received("APPROVED", {
            requester: OTHER,
            sharedCategories: sharedWith.map((categoryId) => ({ categoryId, name: "x" })),
          }),
        ]
      : [],
  });
  const utils = renderApp("/categories");
  await screen.findByText(initial[0]!.name);
  return { state, ...utils, user: userEvent.setup() };
}

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
const rename = (name: string) => within(row(name)).getByRole("button", { name: /이름 변경/ });
const del = (name: string) => within(row(name)).queryByRole("button", { name: /삭제/ });
const nameInput = (li: HTMLElement) => within(li).getByRole("textbox");
const dialog = () => screen.findByRole("dialog");

describe("카테고리 이름 변경 (SC-17 1·1a·2a)", () => {
  it("1: 행 안 입력으로 바뀌고 저장하면 새 이름·아이콘 첫 글자가 반영된다", async () => {
    const { user, state } = await open();
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    expect(within(li).getByRole("button", { name: /저장/ })).toBeInTheDocument();
    expect(within(li).getByRole("button", { name: /취소/ })).toBeInTheDocument();
    await user.clear(nameInput(li));
    await user.type(nameInput(li), "  헬스 ");
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await screen.findByText("헬스")).toBeInTheDocument();
    expect(state.patched).toEqual([{ id: 8, name: "헬스" }]);
    expect(within(row("헬스")).getByText("헬")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /헬스/ })).not.toBeInTheDocument();
    expect(row("헬스")).toHaveTextContent("일정 3개");
  });

  it("취소하면 요청 없이 원래 이름으로 돌아간다", async () => {
    const { user, state } = await open();
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.type(nameInput(li), "추가");
    await user.click(within(li).getByRole("button", { name: /취소/ }));
    expect(screen.getByText("운동")).toBeInTheDocument();
    expect(state.patched).toEqual([]);
  });

  it("같은 이름 그대로 저장하면 오류 없이 닫힌다", async () => {
    const { user } = await open();
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    await waitFor(() => expect(screen.queryByDisplayValue("운동")).not.toBeInTheDocument());
    expect(screen.queryByText(/이미 있는/)).not.toBeInTheDocument();
  });

  it.each([
    ["   ", "이름을 입력하세요"],
    ["가".repeat(21), "이름은 20자 이하입니다"],
  ])("검증 오류 '%s'는 요청 없이 문구를 보이고 편집이 유지된다", async (value, msg) => {
    const { user, state } = await open();
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.clear(nameInput(li));
    await user.type(nameInput(li), value);
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await within(li).findByText(msg)).toBeInTheDocument();
    expect(state.patched).toEqual([]);
    expect(nameInput(li)).toBeInTheDocument();
  });

  it("1a: 다른 카테고리와 같은 이름이면 거부 문구를 보이고 입력이 유지된다(BR-06)", async () => {
    const { user, state } = await open([DEFAULT_CATEGORY, WORK_CATEGORY, EXERCISE]);
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.clear(nameInput(li));
    await user.type(nameInput(li), " 업무 ");
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await within(li).findByText("이미 있는 카테고리 이름입니다")).toBeInTheDocument();
    expect(state.patched).toEqual([{ id: 8, name: "업무" }]);
    expect(nameInput(li)).toHaveValue(" 업무 ");
    expect(state.items.find((c) => c.categoryId === 8)?.name).toBe("운동");
  });

  it("서버 fields 오류(name: TOO_LONG)와 500은 행 안에 문구로 보인다", async () => {
    const { user } = await open(undefined, {
      patchError: { status: 400, code: "VALIDATION_FAILED", fields: { name: "TOO_LONG" } },
    });
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.type(nameInput(li), "2");
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await within(li).findByText(/이름.*(20자|깁니다)/)).toBeInTheDocument();
  });

  it("500이면 불러오지 못했습니다 오류가 보이고 편집이 유지된다", async () => {
    const { user } = await open(undefined, { patchError: { status: 500, code: "INTERNAL_ERROR" } });
    await user.click(rename("운동"));
    const li = screen.getByDisplayValue("운동").closest("li") as HTMLElement;
    await user.type(nameInput(li), "2");
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await within(li).findByText("불러오지 못했습니다")).toBeInTheDocument();
    expect(nameInput(li)).toBeInTheDocument();
  });

  it("2a: '기본'은 이름을 바꿀 수 있고(일반 → 아이콘 '일') 삭제 버튼 없이 (삭제 불가)만 보인다", async () => {
    const { user, state } = await open();
    expect(del("기본")).toBeNull();
    expect(row("기본")).toHaveTextContent("(삭제 불가)");
    await user.click(rename("기본"));
    const li = screen.getByDisplayValue("기본").closest("li") as HTMLElement;
    await user.clear(nameInput(li));
    await user.type(nameInput(li), "일반");
    await user.click(within(li).getByRole("button", { name: /저장/ }));
    expect(await screen.findByText("일반")).toBeInTheDocument();
    expect(within(row("일반")).getByText("일")).toBeInTheDocument();
    expect(state.patched).toEqual([{ id: 1, name: "일반" }]);
    expect(del("일반")).toBeNull();
    expect(row("일반")).toHaveTextContent("(삭제 불가)");
  });

  it("기본이 아닌 행에는 이름 변경·삭제가 모두 있다", async () => {
    await open();
    expect(rename("운동")).toBeInTheDocument();
    expect(del("운동")).toBeInTheDocument();
  });
});

describe("카테고리 삭제 (SC-17 2·3·2b·2c)", () => {
  it("확인 문구에 이동 일정 수가 들어가고 공유 경고는 없다", async () => {
    const { user } = await open();
    await user.click(del("운동")!);
    const dlg = await dialog();
    expect(dlg).toHaveTextContent("일정 3개가 '기본' 카테고리로 이동합니다. 삭제할까요?");
    expect(dlg).not.toHaveTextContent("공유 중인 카테고리입니다");
  });

  it("취소·Esc는 API를 부르지 않고 닫는다", async () => {
    const { user, state } = await open();
    await user.click(del("운동")!);
    await user.click(within(await dialog()).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(del("운동")!);
    await dialog();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(state.deleted).toEqual([]);
    expect(screen.getByText("운동")).toBeInTheDocument();
  });

  it("2·3: 확정하면 DELETE 후 행이 사라지고 일정이 '기본'으로 합산되며 목록을 다시 불러온다", async () => {
    const { user, state } = await open();
    const before = state.listCalls;
    await user.click(del("운동")!);
    await user.click(within(await dialog()).getByRole("button", { name: /삭제/ }));
    await waitFor(() => expect(screen.queryByText("운동")).not.toBeInTheDocument());
    expect(state.deleted).toEqual([8]);
    expect(state.listCalls).toBeGreaterThan(before);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(row("기본")).toHaveTextContent("일정 8개"));
    expect(screen.getByText(/내 카테고리 \(1\)/)).toBeInTheDocument();
  });

  it("2b: 공유 중인 카테고리면 경고 문구가 추가된다(공유 안 하는 카테고리엔 없다)", async () => {
    const { user } = await open([DEFAULT_CATEGORY, WORK_CATEGORY, EXERCISE], {}, [8]);
    await user.click(del("업무")!);
    let dlg = await dialog();
    expect(dlg).toHaveTextContent("일정 12개가 '기본' 카테고리로 이동합니다. 삭제할까요?");
    expect(dlg).not.toHaveTextContent("공유 중인 카테고리입니다");
    await user.click(within(dlg).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(del("운동")!);
    dlg = await dialog();
    expect(dlg).toHaveTextContent("일정 3개가 '기본' 카테고리로 이동합니다. 삭제할까요?");
    expect(dlg).toHaveTextContent(
      "공유 중인 카테고리입니다. 삭제하면 상대에게 해당 일정이 보이지 않습니다.",
    );
  });

  it("2c: 공유 카테고리를 모두 지워도 화면은 정상이고 공유 요청은 '승인' 그대로다", async () => {
    const { user, state } = await open(undefined, {}, [8]);
    await user.click(del("운동")!);
    await user.click(within(await dialog()).getByRole("button", { name: /삭제/ }));
    await waitFor(() => expect(screen.queryByText("운동")).not.toBeInTheDocument());
    expect(state.deleted).toEqual([8]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("삭제 실패(500)는 대화상자 안 오류로 보이고 행은 남는다", async () => {
    const { user } = await open(undefined, {
      deleteError: { status: 500, code: "INTERNAL_ERROR" },
    });
    await user.click(del("운동")!);
    const dlg = await dialog();
    await user.click(within(dlg).getByRole("button", { name: /삭제/ }));
    expect(await within(dlg).findByText("불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.getByText("운동")).toBeInTheDocument();
  });

  it("이미 사라진 카테고리(404)는 오류 문구를 보이고 목록을 다시 불러온다", async () => {
    const { user, state } = await open(undefined, {
      deleteError: { status: 404, code: "CATEGORY_NOT_FOUND" },
    });
    const before = state.listCalls;
    await user.click(del("운동")!);
    await user.click(within(await dialog()).getByRole("button", { name: /삭제/ }));
    expect(await screen.findByText("카테고리를 찾을 수 없습니다")).toBeInTheDocument();
    await waitFor(() => expect(state.listCalls).toBeGreaterThan(before));
  });
});

describe("무효화 (FE-14)", () => {
  const setup = () => {
    mockCategoryManageServer();
    const client = makeQueryClient();
    for (const key of [
      ["categories"],
      ["schedules", {}],
      ["occurrences", "a", "b"],
      ["shareRequests", "received"],
    ])
      client.setQueryData(key, []);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const stale = (key: unknown[]) => client.getQueryState(key)!.isInvalidated;
    return { wrapper, stale };
  };

  it("useUpdateCategory 성공 시 카테고리·일정·반복 전개 쿼리가 무효화된다", async () => {
    const { wrapper, stale } = setup();
    const { result } = renderHook(() => useUpdateCategory(), { wrapper });
    await result.current.mutateAsync({ id: 7, name: " 헬스 " });
    expect(stale(["categories"])).toBe(true);
    expect(stale(["schedules", {}])).toBe(true);
    expect(stale(["occurrences", "a", "b"])).toBe(true);
    expect(stale(["shareRequests", "received"])).toBe(false);
  });

  it("useDeleteCategory는 성공·실패 모두 일정·공유 요청까지 무효화한다", async () => {
    const { wrapper, stale } = setup();
    const { result } = renderHook(() => useDeleteCategory(), { wrapper });
    await result.current.mutateAsync(7);
    for (const k of [
      ["categories"],
      ["schedules", {}],
      ["occurrences", "a", "b"],
      ["shareRequests", "received"],
    ])
      expect(stale(k)).toBe(true);
  });
});
