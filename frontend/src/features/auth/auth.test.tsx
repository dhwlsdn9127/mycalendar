import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";
import { getAccessToken, request, setAccessToken } from "../../api/client";
import { API_BASE, FRESH_TOKEN, USER, errorBody } from "../../test/fixtures";
import { renderApp, renderWithProviders } from "../../test/renderWithProviders";
import { server } from "../../test/server";
import { mockLoggedInServer } from "../../test/session";
import { useAuth } from "./useAuth";

function Probe() {
  const { status, user } = useAuth();
  return (
    <p data-testid="probe">
      {status}:{user?.name ?? "-"}
    </p>
  );
}

describe("AuthProvider: 세션 복원 (SC-02 3)", () => {
  it("시작 시 재발급으로 세션을 복원한다(새로고침 시나리오)", async () => {
    mockLoggedInServer();
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("loading");
    await waitFor(() =>
      expect(screen.getByTestId("probe")).toHaveTextContent(`authenticated:${USER.name}`),
    );
    expect(getAccessToken()).toBe(FRESH_TOKEN);
  });

  it("재발급이 실패하면 anonymous가 된다", async () => {
    renderWithProviders(<Probe />); // 기본 핸들러: refresh 401
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("anonymous:-"));
    expect(getAccessToken()).toBeNull();
  });

  it("네트워크 오류로 복원에 실패해도 anonymous로 끝난다(로딩에 멈추지 않는다)", async () => {
    server.use(http.post(`${API_BASE}/v1/auth/refresh`, () => HttpResponse.error()));
    renderWithProviders(<Probe />);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("anonymous"));
  });

  it("StrictMode(effect 2회)에서도 재발급 요청은 1번이다", async () => {
    const s = mockLoggedInServer();
    renderWithProviders(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("authenticated"));
    expect(s.refresh).toBe(1);
  });
});

describe("라우트 가드", () => {
  it("미인증이면 앱 화면 접근 시 /login으로 이동한다(SC-01 1a)", async () => {
    const { router } = renderApp("/");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(await screen.findByRole("button", { name: "로그인" })).toBeInTheDocument();
  });

  it("인증 상태로 /login 접근 시 캘린더로 이동한다", async () => {
    mockLoggedInServer();
    const { router } = renderApp("/login");
    await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
    expect(screen.queryByRole("button", { name: "로그인" })).not.toBeInTheDocument();
  });

  it("인증 상태로 /signup 접근 시 캘린더로 이동한다", async () => {
    mockLoggedInServer();
    const { router } = renderApp("/signup");
    await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
    expect(screen.queryByRole("button", { name: "가입하기" })).not.toBeInTheDocument();
  });

  it("복원 중(loading)에는 로그인 화면이 깜빡이지 않는다", async () => {
    mockLoggedInServer();
    renderApp("/");
    expect(screen.queryByRole("button", { name: "로그인" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("navigation", { name: "주 메뉴" })).toBeInTheDocument(),
    );
  });
});

describe("로그아웃 (SC-02 4)", () => {
  it("로그아웃하면 /login으로 가고, 뒤로 가기·새로고침해도 보호 화면이 보이지 않는다", async () => {
    const s = mockLoggedInServer();
    const user = userEvent.setup();
    const { router, unmount } = renderApp("/");
    await waitFor(() =>
      expect(screen.getByRole("navigation", { name: "주 메뉴" })).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: `${USER.name} 사용자 메뉴` }));
    await user.click(screen.getByRole("menuitem", { name: "로그아웃" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(s.logout).toBe(1);
    expect(getAccessToken()).toBeNull();

    // 뒤로 가기
    await router.navigate(-1).catch(() => undefined);
    await router.navigate("/");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(screen.queryByRole("navigation", { name: "주 메뉴" })).not.toBeInTheDocument();

    // 새로고침: 앱을 다시 띄워도 재발급이 401이라 로그인 화면
    unmount();
    const again = renderApp("/");
    await waitFor(() => expect(again.router.state.location.pathname).toBe("/login"));
  });

  it("로그아웃 API가 실패해도 클라이언트 세션은 끝난다", async () => {
    mockLoggedInServer();
    server.use(
      http.post(`${API_BASE}/v1/auth/logout`, () =>
        HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/");
    await waitFor(() =>
      expect(screen.getByRole("navigation", { name: "주 메뉴" })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: `${USER.name} 사용자 메뉴` }));
    await user.click(screen.getByRole("menuitem", { name: "로그아웃" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});

describe("세션 만료 (SC-02 2a)", () => {
  it("사용 중 재발급이 실패하면 로그인 화면으로 이동하고 `다시 로그인하세요`를 안내한다", async () => {
    const s = mockLoggedInServer();
    const { router } = renderApp("/calendar");
    await waitFor(() =>
      expect(screen.getByRole("navigation", { name: "주 메뉴" })).toBeInTheDocument(),
    );

    s.loggedIn = false; // 서버에서 세션 폐기
    setAccessToken("stale"); // AT 만료
    await request("/v1/me").catch(() => undefined);

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(await screen.findByText("다시 로그인하세요")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "주 메뉴" })).not.toBeInTheDocument();
  });
});
