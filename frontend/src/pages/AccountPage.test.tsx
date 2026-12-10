import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { getAccessToken, request, setAccessToken } from "../api/client";
import { AuthProvider } from "../features/auth/AuthProvider";
import { routes } from "../router";
import { mockAccountServer } from "../test/account";
import { FRESH_TOKEN, USER } from "../test/fixtures";
import { makeQueryClient } from "../test/renderWithProviders";

async function openAccount(opts: Parameters<typeof mockAccountServer>[0] = {}) {
  const server = mockAccountServer(opts);
  const client = makeQueryClient();
  const router = createMemoryRouter(routes, { initialEntries: ["/account"] });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "계정 설정" });
  return { ...server, client, router, user: userEvent.setup() };
}

const openDialog = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(screen.getByRole("button", { name: "회원 탈퇴" }));
  return screen.findByRole("dialog");
};

describe("AccountPage 표시 (SCR-11)", () => {
  it("로그인ID·이름과 영향 안내, 탈퇴 버튼을 보여 준다", async () => {
    await openAccount();
    const main = within(screen.getByRole("main"));
    expect(main.getByText(USER.loginId)).toBeInTheDocument();
    expect(main.getByText(USER.name)).toBeInTheDocument();
    expect(screen.getByText(/내 일정·카테고리가 모두 삭제/)).toHaveTextContent(
      /진행 중인\s*공유.*종료.*되돌릴 수 없습니다/,
    );
    expect(screen.getByRole("button", { name: "회원 탈퇴" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("회원 탈퇴 확인 대화상자 (SC-21 1)", () => {
  it("탈퇴 버튼은 바로 탈퇴하지 않고 확인 대화상자를 연다", async () => {
    const { user, state } = await openAccount();
    const dialog = await openDialog(user);
    expect(dialog).toHaveTextContent("정말 탈퇴할까요? 모든 데이터가 삭제됩니다.");
    expect(within(dialog).getByRole("button", { name: "취소" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "탈퇴" })).toBeInTheDocument();
    expect(state.deletes).toBe(0);
  });

  it("취소하면 API를 부르지 않고 닫히며 세션이 유지된다", async () => {
    const { user, state, router } = await openAccount();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(state.deletes).toBe(0);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
    expect(router.state.location.pathname).toBe("/account");
  });

  it("Escape로도 닫히고 API를 부르지 않는다", async () => {
    const { user, state } = await openAccount();
    await openDialog(user);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(state.deletes).toBe(0);
  });
});

describe("탈퇴 성공 (SC-21 2)", () => {
  it("DELETE /v1/me 후 AT 폐기·캐시 비움·/login 이동", async () => {
    const { user, state, client, router } = await openAccount();
    client.setQueryData(["seed"], { secret: 1 });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "탈퇴" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(state.deletes).toBe(1);
    expect(state.auth[0]).toBe(`Bearer ${FRESH_TOKEN}`);
    expect(getAccessToken()).toBeNull();
    expect(client.getQueryData(["seed"])).toBeUndefined();
    expect(await screen.findByRole("button", { name: "로그인" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "주 메뉴" })).not.toBeInTheDocument();
  });

  it("처리 중에는 중복 제출되지 않는다", async () => {
    const { user, state, router } = await openAccount({ delayMs: 150 });
    const dialog = await openDialog(user);
    const confirm = within(dialog).getByRole("button", { name: "탈퇴" });
    await user.dblClick(confirm);
    await user.click(confirm);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(state.deletes).toBe(1);
  });

  it("처리 중에는 취소가 막힌다", async () => {
    const { user, router } = await openAccount({ delayMs: 150 });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "탈퇴" }));
    expect(within(dialog).getByRole("button", { name: "취소" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});

describe("탈퇴 실패", () => {
  it("서버 오류는 대화상자 안 alert로 보이고 세션·화면이 유지된다", async () => {
    const { user, state, router } = await openAccount({
      fail: { status: 500, code: "INTERNAL_ERROR" },
    });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "탈퇴" }));

    const alert = await within(await screen.findByRole("dialog")).findByRole("alert");
    expect(alert).toHaveTextContent("불러오지 못했습니다");
    expect(state.deletes).toBe(1);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
    expect(router.state.location.pathname).toBe("/account");
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "탈퇴" })).toBeEnabled();
  });

  it("실패 뒤 다시 시도할 수 있다(취소도 가능)", async () => {
    const { user, state } = await openAccount({ fail: { status: 500, code: "INTERNAL_ERROR" } });
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "탈퇴" }));
    await within(dialog).findByRole("alert");
    await user.click(within(dialog).getByRole("button", { name: "탈퇴" }));
    await waitFor(() => expect(state.deletes).toBe(2));
    await user.click(within(dialog).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("탈퇴한 계정의 다른 브라우저 세션 (SC-21 2, FE-15 완료 조건 2)", () => {
  it("다음 재발급이 실패하면 세션 만료로 /login 이동", async () => {
    const { session, router } = await openAccount();
    // 다른 브라우저에서 탈퇴해 서버 세션(RT)이 끝나고 이 브라우저의 AT는 만료된 상태.
    session.loggedIn = false;
    setAccessToken("stale");
    await request("/v1/me").catch(() => undefined);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(await screen.findByText("다시 로그인하세요")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "주 메뉴" })).not.toBeInTheDocument();
  });
});
