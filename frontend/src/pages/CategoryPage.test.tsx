import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { API_BASE, errorBody } from "../test/fixtures";
import { renderApp } from "../test/renderWithProviders";
import { server } from "../test/server";
import { mockLoggedInServer } from "../test/session";
import { DEFAULT_CATEGORY, WORK_CATEGORY, mockCategoryServer } from "../test/categories";
import { mockCategoryManageServer } from "../test/categoryManage";

async function open(route = "/categories") {
  mockLoggedInServer();
  const utils = renderApp(route);
  return { ...utils, user: userEvent.setup() };
}

const input = () => screen.getByLabelText("새 카테고리");
const addBtn = () => screen.getByRole("button", { name: "추가" });
const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("CategoryPage (SCR-07, SC-03 1)", () => {
  it("목록: 첫 글자 배지·이름·일정 수, 기본은 (삭제 불가)", async () => {
    mockCategoryServer([
      DEFAULT_CATEGORY,
      WORK_CATEGORY,
      { categoryId: 9, name: "study", isDefault: false, scheduleCount: 0 },
    ]);
    await open();
    await screen.findByText("업무");
    const def = row("기본");
    expect(within(def).getByText("기")).toBeInTheDocument();
    expect(def).toHaveTextContent("일정 5개");
    expect(def).toHaveTextContent("(삭제 불가)");
    const work = row("업무");
    expect(within(work).getByText("업")).toBeInTheDocument();
    expect(work).toHaveTextContent("일정 12개");
    expect(work).not.toHaveTextContent("(삭제 불가)");
    const study = row("study");
    expect(within(study).getByText("S")).toBeInTheDocument();
    expect(study).toHaveTextContent("일정 0개");
    expect(screen.getAllByText("(삭제 불가)")).toHaveLength(1);
  });

  it("로딩 중에는 Skeleton이 보이고 끝나면 사라진다", async () => {
    mockCategoryServer();
    await open();
    expect(await screen.findByRole("status")).toBeInTheDocument();
    await screen.findByText("업무");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("목록 조회 실패 시 ErrorBanner를 보이고 다시 시도로 복구된다", async () => {
    let fail = true;
    server.use(
      http.get(`${API_BASE}/v1/categories`, () =>
        fail
          ? HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 })
          : HttpResponse.json({ items: [DEFAULT_CATEGORY] }),
      ),
    );
    const { user } = await open();
    expect(await screen.findByRole("alert")).toHaveTextContent("불러오지 못했습니다");
    fail = false;
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("기본")).toBeInTheDocument();
  });

  it("추가 성공: 앞뒤 공백을 제거해 보내고 목록 끝에 나타나며 입력이 비워진다", async () => {
    const srv = mockCategoryServer();
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "  운동 ");
    await user.click(addBtn());
    expect(await screen.findByText("운동")).toBeInTheDocument();
    expect(srv.posted).toEqual([{ name: "운동" }]);
    expect(input()).toHaveValue("");
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items[items.length - 1]).toContain("운동");
  });

  it("이름을 비우면(공백만) 요청 없이 '이름을 입력하세요'", async () => {
    const srv = mockCategoryServer();
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "   ");
    await user.click(addBtn());
    expect(await screen.findByText("이름을 입력하세요")).toBeInTheDocument();
    expect(srv.posted).toEqual([]);
  });

  it("21자 이상이면 요청 없이 '이름은 20자 이하입니다'", async () => {
    const srv = mockCategoryServer();
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "가".repeat(21));
    await user.click(addBtn());
    expect(await screen.findByText("이름은 20자 이하입니다")).toBeInTheDocument();
    expect(srv.posted).toEqual([]);
    expect(input()).toHaveValue("가".repeat(21));
  });

  it("20자는 허용된다", async () => {
    const srv = mockCategoryServer();
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "나".repeat(20));
    await user.click(addBtn());
    await waitFor(() => expect(srv.posted).toHaveLength(1));
  });

  it("중복(CATEGORY_NAME_TAKEN)은 서버 오류 문구를 보이고 입력을 유지한다", async () => {
    mockCategoryServer(undefined, { postError: { status: 409, code: "CATEGORY_NAME_TAKEN" } });
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), " 업무 ");
    await user.click(addBtn());
    expect(await screen.findByText("이미 있는 카테고리 이름입니다")).toBeInTheDocument();
    expect(input()).toHaveValue(" 업무 ");
    expect(screen.getAllByText("업무")).toHaveLength(1);
  });

  it("서버 fields 오류(name: TOO_LONG)는 이름 입력 옆에 문구로 보이고 입력이 유지된다", async () => {
    mockCategoryServer(undefined, {
      postError: { status: 400, code: "VALIDATION_FAILED", fields: { name: "TOO_LONG" } },
    });
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "운동");
    await user.click(addBtn());
    expect(await screen.findByText(/이름.*(20자|깁니다)/)).toBeInTheDocument();
    expect(input()).toHaveValue("운동");
  });

  it("저장 실패(500) 시 입력값이 유지되고 오류가 보인다", async () => {
    mockCategoryServer(undefined, { postError: { status: 500, code: "INTERNAL_ERROR" } });
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "운동");
    await user.click(addBtn());
    expect(await screen.findByText("불러오지 못했습니다")).toBeInTheDocument();
    expect(input()).toHaveValue("운동");
    expect(screen.queryByText("운동", { selector: "li *" })).not.toBeInTheDocument();
  });
});

describe("CategoryPage P1 행 동작 (SCR-07 ④, SC-17)", () => {
  it("행마다 이름 변경, 기본 외에는 삭제가 있고 기본은 (삭제 불가)만 보인다", async () => {
    mockCategoryManageServer();
    await open();
    await screen.findByText("업무");
    expect(screen.getAllByRole("button", { name: /이름 변경/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /삭제/ })).toHaveLength(1);
    expect(within(row("기본")).queryByRole("button", { name: /삭제/ })).toBeNull();
  });

  it("행 이름 변경·삭제는 새 카테고리 입력값과 건수 제목에 영향을 주지 않는다", async () => {
    const srv = mockCategoryManageServer();
    const { user } = await open();
    await screen.findByText("업무");
    await user.type(input(), "초안");
    await user.click(screen.getByRole("button", { name: "업무 이름 변경" }));
    await user.clear(screen.getByLabelText("업무 이름"));
    await user.type(screen.getByLabelText("업무 이름"), "회사");
    await user.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("회사")).toBeInTheDocument();
    expect(input()).toHaveValue("초안");
    await user.click(screen.getByRole("button", { name: "회사 삭제" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "삭제" }),
    );
    await waitFor(() => expect(screen.queryByText("회사")).not.toBeInTheDocument());
    expect(srv.patched).toEqual([{ id: 7, name: "회사" }]);
    expect(srv.deleted).toEqual([7]);
    expect(screen.getByText(/내 카테고리 \(1\)/)).toBeInTheDocument();
    expect(input()).toHaveValue("초안");
  });
});

describe("라우팅·인증 가드", () => {
  it("로그인 상태에서 /categories는 카테고리 화면을 보여 준다", async () => {
    mockCategoryServer();
    const { router } = await open();
    expect(await screen.findByRole("heading", { name: /카테고리 관리/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/categories");
  });

  it("비로그인이면 /login으로 보낸다", async () => {
    const { router } = renderApp("/categories");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});
