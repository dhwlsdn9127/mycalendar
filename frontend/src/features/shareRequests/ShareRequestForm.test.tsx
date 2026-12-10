import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/renderWithProviders";
import { mockLoggedInServer } from "../../test/session";
import { mockShareServer } from "../../test/shareRequests";
import { ShareRequestForm } from "./ShareRequestForm";

function setup(opts: Parameters<typeof mockShareServer>[1] = {}) {
  mockLoggedInServer();
  const state = mockShareServer({}, opts);
  const onClose = vi.fn();
  const onSent = vi.fn();
  renderWithProviders(<ShareRequestForm onClose={onClose} onSent={onSent} />);
  return { state, onClose, onSent, user: userEvent.setup() };
}
const idInput = () => screen.getByLabelText("상대 로그인ID *");
const msgInput = () => screen.getByLabelText("요청 이유 *");
const send = () => screen.getByRole("button", { name: "요청 보내기" });
const fill = async (user: ReturnType<typeof userEvent.setup>, id: string, msg: string) => {
  if (id) await user.type(idInput(), id);
  if (msg) {
    await user.click(msgInput());
    await user.paste(msg);
  }
};

describe("ShareRequestForm (SCR-08, SC-09)", () => {
  it("초기: 카운터 0/200, 두 필드가 비면 요청 버튼 비활성", async () => {
    const { user } = setup();
    expect(screen.getByText("0/200")).toBeInTheDocument();
    expect(send()).toBeDisabled();
    await fill(user, "jiyoung", "");
    expect(send()).toBeDisabled();
    await fill(user, "", "안녕하세요");
    expect(send()).toBeEnabled();
  });

  it("공백뿐인 ID·메시지는 비활성(공백 제거 후 0자)", async () => {
    const { user } = setup();
    await fill(user, "   ", "   \n ");
    expect(screen.getByText("0/200")).toBeInTheDocument();
    expect(send()).toBeDisabled();
  });

  it("카운터는 앞뒤 공백을 제거한 길이이고 줄바꿈은 센다(BR-14)", async () => {
    const { user } = setup();
    await fill(user, "jiyoung", "  가\n나  ");
    expect(screen.getByText("3/200")).toBeInTheDocument();
  });

  it("정확히 200자는 허용(전송됨, 공백 제거본), 201자는 비활성+강조(입력은 막지 않음)", async () => {
    const { user, state, onSent } = setup();
    await fill(user, " jiyoung ", ` ${"가".repeat(99)}\n${"가".repeat(100)} `);
    expect(screen.getByText("200/200")).toBeInTheDocument();
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(state.posted).toEqual([
      { providerLoginId: "jiyoung", message: `${"가".repeat(99)}\n${"가".repeat(100)}` },
    ]);
  });

  it("201자: 카운터 201/200, 버튼 비활성, 입력은 유지", async () => {
    const { user } = setup();
    await fill(user, "jiyoung", "가".repeat(201));
    expect(screen.getByText("201/200")).toBeInTheDocument();
    expect(send()).toBeDisabled();
    expect(msgInput()).toHaveValue("가".repeat(201));
  });

  it("이모지는 1자로 센다", async () => {
    const { user } = setup();
    await fill(user, "jiyoung", "😀😀");
    expect(screen.getByText("2/200")).toBeInTheDocument();
  });

  it("성공: 본문 전송 후 onSent 호출(창 닫기·이동은 호출자 몫)", async () => {
    const { user, state, onSent } = setup();
    await fill(user, "jiyoung", "일정 공유 부탁해요");
    await user.click(send());
    await waitFor(() => expect(onSent).toHaveBeenCalledTimes(1));
    expect(state.posted).toEqual([{ providerLoginId: "jiyoung", message: "일정 공유 부탁해요" }]);
  });

  it("취소 버튼은 onClose를 호출한다", async () => {
    const { user, onClose } = setup();
    await user.click(screen.getByRole("button", { name: "취소" }));
    expect(onClose).toHaveBeenCalled();
  });

  it.each([
    ["SC-09 1b 자기 자신", 422, "SHARE_SELF_REQUEST", "자기 자신에게는 요청할 수 없습니다"],
    ["SC-09 1c 없는 ID", 404, "TARGET_USER_NOT_FOUND", "해당 로그인ID의 사용자를 찾을 수 없습니다"],
    ["SC-09 1d 진행 중 공유", 409, "SHARE_ALREADY_ACTIVE", "이미 진행 중인 공유가 있습니다"],
  ])("%s: 서버 오류 문구를 보이고 입력값을 유지한다", async (_n, status, code, text) => {
    const { user, onSent } = setup({ postError: { status, code } });
    await fill(user, "jiyoung", "부탁해요");
    await user.click(send());
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(idInput()).toHaveValue("jiyoung");
    expect(msgInput()).toHaveValue("부탁해요");
    expect(onSent).not.toHaveBeenCalled();
    expect(send()).toBeEnabled();
  });

  it("SC-09 1a: 서버 fields.message TOO_LONG → '요청 이유는 1~200자입니다'", async () => {
    const { user } = setup({
      postError: { status: 400, code: "VALIDATION_FAILED", fields: { message: "TOO_LONG" } },
    });
    await fill(user, "jiyoung", "부탁해요");
    await user.click(send());
    expect(await screen.findByText("요청 이유는 1~200자입니다")).toBeInTheDocument();
  });

  it("서버 fields.providerLoginId REQUIRED → ID 필드 오류", async () => {
    const { user } = setup({
      postError: {
        status: 400,
        code: "VALIDATION_FAILED",
        fields: { providerLoginId: "REQUIRED" },
      },
    });
    await fill(user, "jiyoung", "부탁해요");
    await user.click(send());
    expect(await screen.findByText("로그인ID를 입력하세요")).toBeInTheDocument();
    expect(idInput()).toHaveAttribute("aria-invalid", "true");
  });

  it("오류 후 입력을 고치면 필드 오류가 사라진다", async () => {
    const { user } = setup({
      postError: { status: 400, code: "VALIDATION_FAILED", fields: { message: "TOO_LONG" } },
    });
    await fill(user, "jiyoung", "부탁해요");
    await user.click(send());
    await screen.findByText("요청 이유는 1~200자입니다");
    await user.type(msgInput(), "!");
    expect(screen.queryByText("요청 이유는 1~200자입니다")).not.toBeInTheDocument();
  });

  it("그 밖의 서버 오류는 배너 문구", async () => {
    const { user } = setup({ postError: { status: 500, code: "INTERNAL_ERROR" } });
    await fill(user, "jiyoung", "부탁해요");
    await user.click(send());
    expect(await screen.findByRole("alert")).toHaveTextContent("불러오지 못했습니다");
  });
});
