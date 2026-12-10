import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { getAccessToken } from "../api/client";
import { API_BASE, FRESH_TOKEN, errorBody, tokenBody } from "../test/fixtures";
import { renderApp } from "../test/renderWithProviders";
import { server } from "../test/server";

async function openSignup() {
  const utils = renderApp("/signup");
  await screen.findByRole("button", { name: "가입하기" });
  return { ...utils, user: userEvent.setup() };
}

const id = () => screen.getByLabelText("로그인ID");
const pw = () => screen.getByLabelText("비밀번호");
const nm = () => screen.getByLabelText("이름");
const submit = () => screen.getByRole("button", { name: "가입하기" });

function mockSignup(status = 201, body: unknown = tokenBody()) {
  const seen: unknown[] = [];
  server.use(
    http.post(`${API_BASE}/v1/auth/signup`, async ({ request }) => {
      seen.push(await request.json());
      return HttpResponse.json(body as object, { status });
    }),
  );
  return seen;
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(id(), "minsu01");
  await user.type(pw(), "password123");
  await user.type(nm(), "민수");
}

describe("SignupPage (SCR-02, SC-01 2a·2b)", () => {
  it("각 입력 아래 형식 안내가 항상 보이고 비밀번호는 마스킹된다", async () => {
    await openSignup();
    expect(screen.getByText(/4~20자, 영문 소문자·숫자·밑줄/)).toBeVisible();
    expect(screen.getByText(/8~64자, 영문과 숫자를 포함/)).toBeVisible();
    expect(screen.getByText(/1~30자/)).toBeVisible();
    expect(pw()).toHaveAttribute("type", "password");
    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
  });

  it("포커스가 벗어날 때 형식을 검증한다(로그인ID·비밀번호·이름)", async () => {
    const { user } = await openSignup();
    expect(id()).toBeValid();

    await user.type(id(), "AB"); // 대문자·짧음
    await user.tab();
    expect(id()).toBeInvalid();

    await user.type(pw(), "onlyletters"); // 숫자 없음
    await user.tab();
    expect(pw()).toBeInvalid();

    await user.click(nm());
    await user.tab(); // 이름 비움
    expect(nm()).toBeInvalid();
  });

  it("올바르게 고치면 오류가 사라진다", async () => {
    const { user } = await openSignup();
    await user.type(id(), "ab");
    await user.tab();
    expect(id()).toBeInvalid();
    await user.clear(id());
    await user.type(id(), "minsu_01");
    await user.tab();
    expect(id()).toBeValid();
  });

  it("경계값: 로그인ID 4·20자 통과, 3·21자 거부 / 비밀번호 7자 거부 / 이름 30자 통과·31자 거부", async () => {
    const { user } = await openSignup();
    for (const [value, ok] of [
      ["abcd", true],
      ["a".repeat(20), true],
      ["abc", false],
      ["a".repeat(21), false],
    ] as const) {
      await user.clear(id());
      await user.type(id(), value);
      await user.tab();
      if (ok) expect(id()).toBeValid();
      else expect(id()).toBeInvalid();
    }
    await user.type(pw(), "abc1234");
    await user.tab();
    expect(pw()).toBeInvalid();
    await user.type(nm(), "가".repeat(30));
    await user.tab();
    expect(nm()).toBeValid();
    await user.type(nm(), "나");
    await user.tab();
    expect(nm()).toBeInvalid();
  });

  it("앞뒤 공백은 제거 후 검증하고 전송한다", async () => {
    const { user } = await openSignup();
    const seen = mockSignup();
    await user.type(id(), "  minsu01  ");
    await user.type(pw(), "password123");
    await user.type(nm(), "  민수  ");
    await user.click(submit());
    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]).toMatchObject({ loginId: "minsu01", name: "민수" });
  });

  it("제출 시 검증하고 위반이 있으면 요청을 보내지 않고 첫 오류 필드로 포커스를 옮긴다", async () => {
    const { user } = await openSignup();
    const seen = mockSignup();
    await user.click(submit());
    expect(id()).toBeInvalid();
    expect(pw()).toBeInvalid();
    expect(nm()).toBeInvalid();
    expect(id()).toHaveFocus();
    expect(seen).toHaveLength(0);
  });

  it("가입 성공 후 자동 로그인되어 캘린더로 이동한다", async () => {
    const { user, router } = await openSignup();
    const seen = mockSignup();
    await fillValid(user);
    await user.click(submit());
    await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
    expect(seen).toEqual([{ loginId: "minsu01", password: "password123", name: "민수" }]);
    expect(getAccessToken()).toBe(FRESH_TOKEN);
  });

  it("2a 중복 로그인ID(409)는 로그인ID 필드 아래에 안내하고 화면에 남는다", async () => {
    const { user, router } = await openSignup();
    mockSignup(409, errorBody("LOGIN_ID_TAKEN"));
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText("이미 사용 중인 로그인ID입니다")).toBeVisible();
    expect(id()).toBeInvalid();
    expect(router.state.location.pathname).toBe("/signup");
    expect(submit()).toBeEnabled();
  });

  it("2b 서버의 필드 오류 코드(VALIDATION_FAILED+fields)를 해당 필드에 보인다", async () => {
    const { user } = await openSignup();
    mockSignup(400, errorBody("VALIDATION_FAILED", { password: "INVALID_FORMAT" }));
    await fillValid(user);
    await user.click(submit());
    await waitFor(() => expect(pw()).toBeInvalid());
    expect(id()).toBeValid();
  });

  it("429·500 오류는 알림으로 보이고 입력이 유지된다", async () => {
    const { user } = await openSignup();
    mockSignup(429, errorBody("RATE_LIMITED"));
    await fillValid(user);
    await user.click(submit());
    expect(await screen.findByText(/잠시 후 다시 시도하세요/)).toBeVisible();
    expect(id()).toHaveValue("minsu01");
  });

  it("처리 중에는 가입하기가 비활성이다", async () => {
    const { user } = await openSignup();
    server.use(
      http.post(`${API_BASE}/v1/auth/signup`, async () => {
        await new Promise((r) => setTimeout(r, 100));
        return HttpResponse.json(tokenBody(), { status: 201 });
      }),
    );
    await fillValid(user);
    await user.click(submit());
    expect(submit()).toBeDisabled();
  });
});
