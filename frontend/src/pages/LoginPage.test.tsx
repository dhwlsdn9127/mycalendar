import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { getAccessToken } from "../api/client";
import { API_BASE, FRESH_TOKEN, errorBody } from "../test/fixtures";
import { renderApp } from "../test/renderWithProviders";
import { server } from "../test/server";

async function openLogin() {
  const utils = renderApp("/login");
  await screen.findByRole("button", { name: "로그인" });
  return { ...utils, user: userEvent.setup() };
}

const idField = () => screen.getByLabelText("로그인ID");
const pwField = () => screen.getByLabelText("비밀번호");
const submit = () => screen.getByRole("button", { name: "로그인" });

function mockLogin(status: number, body: unknown) {
  const seen: unknown[] = [];
  server.use(
    http.post(`${API_BASE}/v1/auth/login`, async ({ request }) => {
      seen.push(await request.json());
      return HttpResponse.json(body as object, { status });
    }),
  );
  return seen;
}

describe("LoginPage (SCR-01, SC-01 4a)", () => {
  it("구성: 로그인ID·비밀번호(마스킹)·회원가입 링크가 있고 비밀번호 찾기는 없다", async () => {
    await openLogin();
    expect(idField()).toBeInTheDocument();
    expect(pwField()).toHaveAttribute("type", "password");
    expect(screen.getByRole("link", { name: "회원가입" })).toHaveAttribute("href", "/signup");
    expect(screen.queryByText(/비밀번호 찾기/)).not.toBeInTheDocument();
  });

  it("두 필드가 비면 로그인 버튼이 비활성이고, 채우면 활성이다", async () => {
    const { user } = await openLogin();
    expect(submit()).toBeDisabled();
    await user.type(idField(), "minsu01");
    expect(submit()).toBeDisabled();
    await user.type(pwField(), "password123");
    expect(submit()).toBeEnabled();
  });

  it("성공하면 캘린더로 이동하고 AT는 메모리에만 있다", async () => {
    const { user, router } = await openLogin();
    const seen = mockLogin(200, { accessToken: FRESH_TOKEN, tokenType: "Bearer", expiresIn: 900 });
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123");
    await user.click(submit());
    await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
    expect(seen).toEqual([{ loginId: "minsu01", password: "password123" }]);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it("Enter로 제출한다", async () => {
    const { user, router } = await openLogin();
    mockLogin(200, { accessToken: FRESH_TOKEN, tokenType: "Bearer", expiresIn: 900 });
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
  });

  it("4a 자격 증명 오류는 어느 값이 틀렸는지 구분하지 않는 문구를 보이고 화면에 남는다", async () => {
    const { user, router } = await openLogin();
    mockLogin(401, errorBody("AUTH_INVALID_CREDENTIALS"));
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "wrongpass1");
    await user.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "로그인ID 또는 비밀번호가 올바르지 않습니다",
    );
    expect(router.state.location.pathname).toBe("/login");
    expect(idField()).toHaveValue("minsu01"); // 입력 유지
  });

  it("4a 분당 10회 초과(429)면 `잠시 후 다시 시도하세요`를 보인다", async () => {
    const { user } = await openLogin();
    mockLogin(429, errorBody("RATE_LIMITED"));
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123");
    await user.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("잠시 후 다시 시도하세요");
  });

  it("서버 오류(500)면 오류 문구를 보이고 다시 제출할 수 있다", async () => {
    const { user } = await openLogin();
    mockLogin(500, errorBody("INTERNAL_ERROR"));
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123");
    await user.click(submit());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it("네트워크 실패여도 오류를 보이고 멈추지 않는다", async () => {
    const { user } = await openLogin();
    server.use(http.post(`${API_BASE}/v1/auth/login`, () => HttpResponse.error()));
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123");
    await user.click(submit());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it("처리 중에는 중복 제출되지 않는다", async () => {
    const { user } = await openLogin();
    let calls = 0;
    server.use(
      http.post(`${API_BASE}/v1/auth/login`, async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 50));
        return HttpResponse.json({ accessToken: FRESH_TOKEN, tokenType: "Bearer", expiresIn: 900 });
      }),
    );
    await user.type(idField(), "minsu01");
    await user.type(pwField(), "password123");
    await user.dblClick(submit());
    await waitFor(() => expect(calls).toBeGreaterThan(0));
    expect(calls).toBe(1);
  });
});
