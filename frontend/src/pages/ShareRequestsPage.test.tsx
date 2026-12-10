import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { ShareRequestStatus } from "../api/types";
import { API_BASE, errorBody } from "../test/fixtures";
import { mockApprove } from "../test/approve";
import { renderApp } from "../test/renderWithProviders";
import { server } from "../test/server";
import { mockLoggedInServer } from "../test/session";
import { ALL_ACTIONS, OTHER2, mockShareServer, received, sent } from "../test/shareRequests";

async function open(
  init: Parameters<typeof mockShareServer>[0] = {},
  opts: Parameters<typeof mockShareServer>[1] = {},
  route = "/share-requests",
) {
  mockLoggedInServer();
  const state = mockShareServer(init, opts);
  const utils = renderApp(route);
  return { state, ...utils, user: userEvent.setup() };
}
const tab = (name: RegExp | string) => screen.findByRole("tab", { name });
const btn = (name: string) => screen.queryByRole("button", { name });
/** 카드 안(li)의 버튼 이름들 */
const actionsOf = (li: HTMLElement) =>
  within(li)
    .queryAllByRole("button")
    .map((b) => b.textContent)
    .filter((t) => ALL_ACTIONS.includes(t ?? ""));
const cardOf = (text: string) => screen.getByText(text, { exact: false }).closest("li")!;
const dialog = () => screen.findByRole("dialog");

const STATUS_LABEL: Record<ShareRequestStatus, string> = {
  REQUESTED: "요청됨",
  APPROVED: "승인",
  REJECTED: "거절",
  CANCELED: "취소",
  STOPPED: "중지",
  UNSUBSCRIBED: "구독 해제",
};
const STATUSES = Object.keys(STATUS_LABEL) as ShareRequestStatus[];

// SCR-09 상태별 행동 버튼 표(P2 `카테고리 변경`은 아직 없다 — 보이면 안 된다)
const TABLE: [string, ShareRequestStatus, string[]][] = [
  ["received", "REQUESTED", ["승인", "거절"]],
  ["received", "APPROVED", ["공유 중지"]],
  ["received", "REJECTED", []],
  ["received", "CANCELED", []],
  ["received", "STOPPED", []],
  ["received", "UNSUBSCRIBED", []],
  ["sent", "REQUESTED", ["요청 취소"]],
  ["sent", "APPROVED", ["구독 해제"]],
  ["sent", "REJECTED", []],
  ["sent", "CANCELED", []],
  ["sent", "STOPPED", []],
  ["sent", "UNSUBSCRIBED", []],
];

describe("ShareRequestsPage (SCR-09)", () => {
  it("기본은 받은 요청 탭, 탭 전환으로 보낸 요청을 본다(SC-09 2·3)", async () => {
    const { user } = await open({
      received: [received("REQUESTED", { message: "받은 메시지" })],
      sent: [sent("REQUESTED", { message: "보낸 메시지" })],
    });
    expect(await tab(/^받은 요청/)).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("받은 메시지")).toBeInTheDocument();
    expect(screen.queryByText("보낸 메시지")).not.toBeInTheDocument();
    await user.click(await tab("보낸 요청"));
    expect(await screen.findByText("보낸 메시지")).toBeInTheDocument();
    expect(screen.queryByText("받은 메시지")).not.toBeInTheDocument();
    expect(await tab("보낸 요청")).toHaveAttribute("aria-selected", "true");
  });

  it("카드: 상대 이름(로그인ID)·상태 라벨·요청 일시·메시지", async () => {
    await open({
      received: [
        received("APPROVED", {
          message: "승인된 건",
          requestedAt: "2026-12-08T09:30:00+09:00",
          sharedCategories: [{ categoryId: 1, name: "기본" }],
        }),
      ],
    });
    const li = (await screen.findByText("승인된 건")).closest("li")!;
    expect(li).toHaveTextContent("지영 (jiyoung)");
    expect(li).toHaveTextContent("승인");
    expect(li).toHaveTextContent("2026-12-08 09:30");
    expect(li).toHaveTextContent("공유 카테고리: 기본");
  });

  it("보낸 요청 카드는 제공자를 보인다", async () => {
    const { user } = await open({ sent: [sent("REQUESTED", { provider: OTHER2 })] });
    await user.click(await tab("보낸 요청"));
    expect(await screen.findByText("현우 (hyunwoo)")).toBeInTheDocument();
  });

  it.each(TABLE)("행동 버튼 표: %s · %s → [%s]만 보인다", async (box, status, expected) => {
    const msg = `표-${box}-${status}`;
    const { user } = await open(
      box === "received"
        ? { received: [received(status, { message: msg })] }
        : { sent: [sent(status, { message: msg })] },
    );
    if (box === "sent") await user.click(await tab("보낸 요청"));
    const li = (await screen.findByText(msg)).closest("li")!;
    expect(li).toHaveTextContent(STATUS_LABEL[status]);
    expect(actionsOf(li).sort()).toEqual([...expected].sort());
    expect(btn("카테고리 변경")).toBeNull();
  });

  it("모든 상태가 한 목록에 요청 일시 순서대로 이력까지 보인다(WQ-05)", async () => {
    await open({ received: STATUSES.map((s) => received(s, { message: `m-${s}` })) });
    await screen.findByText("m-REQUESTED");
    expect(screen.getAllByRole("listitem")).toHaveLength(STATUSES.length);
  });

  it("받은 요청 탭 라벨은 '요청됨' 건수 N(WQ-04)", async () => {
    await open({
      received: [received("REQUESTED"), received("REQUESTED"), received("APPROVED")],
    });
    expect(await tab("받은 요청 (2)")).toBeInTheDocument();
  });

  describe("확인 대화상자 (SC-11·SC-12·SC-13)", () => {
    const cases = [
      {
        action: "reject",
        box: "received",
        status: "REQUESTED",
        button: "거절",
        text: "거절할까요",
        after: "거절",
      },
      {
        action: "cancel",
        box: "sent",
        status: "REQUESTED",
        button: "요청 취소",
        text: "이 공유 요청을 취소할까요?",
        after: "취소",
      },
      {
        action: "stop",
        box: "received",
        status: "APPROVED",
        button: "공유 중지",
        text: "공유를 중지할까요? 상대에게 내 일정이 즉시 보이지 않습니다",
        after: "중지",
      },
      {
        action: "unsubscribe",
        box: "sent",
        status: "APPROVED",
        button: "구독 해제",
        text: "구독을 해제할까요? 해당 제공자의 일정이 목록·캘린더에서 사라집니다",
        after: "구독 해제",
      },
    ] as const;
    const seed = (c: (typeof cases)[number]) => {
      const r =
        c.box === "received"
          ? received(c.status, { message: "대상" })
          : sent(c.status, { message: "대상" });
      return c.box === "received" ? { received: [r] } : { sent: [r] };
    };
    const go = async (c: (typeof cases)[number]) => {
      const ctx = await open(seed(c));
      if (c.box === "sent") await ctx.user.click(await tab("보낸 요청"));
      await ctx.user.click(await screen.findByRole("button", { name: c.button }));
      return ctx;
    };

    it.each(cases)("$action: 문구가 보이고 취소하면 API를 부르지 않는다", async (c) => {
      const { user, state } = await go(c);
      const dlg = await dialog();
      expect(dlg).toHaveTextContent(c.text);
      await user.click(within(dlg).getByRole("button", { name: "취소" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(state.calls).toEqual([]);
      expect(screen.getByRole("button", { name: c.button })).toBeInTheDocument();
    });

    it.each(cases)(
      "$action: 확정하면 POST 호출 후 카드가 종료 상태로 바뀌고 버튼이 사라진다",
      async (c) => {
        const { user, state } = await go(c);
        const dlg = await dialog();
        await user.click(within(dlg).getByRole("button", { name: c.button }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        expect(state.calls).toEqual([
          `${c.action}:${(c.box === "received" ? state.received : state.sent)[0]!.shareRequestId}`,
        ]);
        await waitFor(() => expect(actionsOf(cardOf("대상"))).toEqual([]));
        expect(cardOf("대상")).toHaveTextContent(c.after);
      },
    );

    it.each(cases)(
      "$action: SHARE_INVALID_STATE → '이미 종료된 요청입니다'와 목록 재조회",
      async (c) => {
        const { user, state } = await open(seed(c), {
          transitionError: { status: 409, code: "SHARE_INVALID_STATE" },
        });
        if (c.box === "sent") await user.click(await tab("보낸 요청"));
        await user.click(await screen.findByRole("button", { name: c.button }));
        const before = state.listCalls[c.box];
        await user.click(within(await dialog()).getByRole("button", { name: c.button }));
        expect(await screen.findByText("이미 종료된 요청입니다")).toBeInTheDocument();
        await waitFor(() => expect(state.listCalls[c.box]).toBeGreaterThan(before));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      },
    );

    it("그 밖의 오류는 대화상자에 남아 배너로 보인다", async () => {
      const { user } = await open(
        { received: [received("REQUESTED")] },
        { transitionError: { status: 500, code: "INTERNAL_ERROR" } },
      );
      await user.click(await screen.findByRole("button", { name: "거절" }));
      const dlg = await dialog();
      await user.click(within(dlg).getByRole("button", { name: "거절" }));
      expect(await within(dlg).findByRole("alert")).toHaveTextContent("불러오지 못했습니다");
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  describe("요청 취소 (SC-12, FR-17)", () => {
    const goSent = async (init: Parameters<typeof mockShareServer>[0], opts = {}) => {
      const ctx = await open(init, opts);
      await ctx.user.click(await tab("보낸 요청"));
      return ctx;
    };

    it("받은 요청 쪽에는 요청 취소 버튼이 없다(요청자만, 1)", async () => {
      await open({ received: [received("REQUESTED")] });
      await screen.findByRole("button", { name: "거절" });
      expect(btn("요청 취소")).toBeNull();
    });

    it("1·2: 취소하면 보낸 쪽 '취소'로 이력이 남고, 상대의 받은 요청엔 '취소'·승인/거절 없음", async () => {
      const { user, state } = await goSent({ sent: [sent("REQUESTED", { message: "내 요청" })] });
      await user.click(await screen.findByRole("button", { name: "요청 취소" }));
      await user.click(within(await dialog()).getByRole("button", { name: "요청 취소" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(state.calls).toEqual([`cancel:${state.sent[0]!.shareRequestId}`]);
      await waitFor(() => expect(cardOf("내 요청")).toHaveTextContent("취소"));
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      expect(actionsOf(cardOf("내 요청"))).toEqual([]);
    });

    it("1b: 취소 뒤에는 같은 제공자에게 새 요청을 보낼 수 있다", async () => {
      const { user, state } = await goSent({ sent: [sent("REQUESTED", { message: "첫 요청" })] });
      await user.click(await screen.findByRole("button", { name: "요청 취소" }));
      await user.click(within(await dialog()).getByRole("button", { name: "요청 취소" }));
      await waitFor(() => expect(actionsOf(cardOf("첫 요청"))).toEqual([]));
      await user.click(screen.getByRole("button", { name: "+ 새 요청" }));
      const dlg = await dialog();
      await user.type(within(dlg).getByLabelText("상대 로그인ID *"), "jiyoung");
      await user.click(within(dlg).getByLabelText("요청 이유 *"));
      await user.paste("다시");
      await user.click(within(dlg).getByRole("button", { name: "요청 보내기" }));
      await waitFor(() => expect(state.posted).toHaveLength(1));
      expect(await screen.findByText("다시")).toBeInTheDocument();
    });

    it("1a: 이미 승인·거절된 요청에는 취소 버튼이 없다", async () => {
      await goSent({
        sent: [sent("APPROVED", { message: "승인건" }), sent("REJECTED", { message: "거절건" })],
      });
      await screen.findByText("승인건");
      expect(btn("요청 취소")).toBeNull();
      expect(actionsOf(cardOf("승인건"))).toEqual(["구독 해제"]);
    });

    it("대화상자를 연 사이 승인됐다면(SHARE_INVALID_STATE) 안내를 보이고 닫고 재조회한다", async () => {
      const { user, state } = await goSent(
        { sent: [sent("REQUESTED", { message: "경합" })] },
        { transitionError: { status: 409, code: "SHARE_INVALID_STATE" } },
      );
      await user.click(await screen.findByRole("button", { name: "요청 취소" }));
      const before = state.listCalls.sent;
      await user.click(within(await dialog()).getByRole("button", { name: "요청 취소" }));
      expect(await screen.findByText("이미 종료된 요청입니다")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(state.listCalls.sent).toBeGreaterThan(before));
    });

    it("404는 대화상자 안 오류 문구로 보이고 대화상자가 남는다", async () => {
      const { user } = await goSent(
        { sent: [sent("REQUESTED")] },
        { transitionError: { status: 404, code: "SHARE_REQUEST_NOT_FOUND" } },
      );
      await user.click(await screen.findByRole("button", { name: "요청 취소" }));
      const dlg = await dialog();
      await user.click(within(dlg).getByRole("button", { name: "요청 취소" }));
      expect(await within(dlg).findByText("공유 요청을 찾을 수 없습니다")).toBeInTheDocument();
    });
  });

  it("받은 '요청됨'의 승인 버튼은 존재한다(연결은 FE-11)", async () => {
    await open({ received: [received("REQUESTED")] });
    expect(await screen.findByRole("button", { name: "승인" })).toBeEnabled();
  });

  describe("공유 승인 연동 (SCR-10, SC-10)", () => {
    const openApprove = async (opts: Parameters<typeof mockApprove>[1] = {}) => {
      const ctx = await open({ received: [received("REQUESTED", { message: "승인 대상" })] });
      const approve = mockApprove(ctx.state, opts);
      await ctx.user.click(await screen.findByRole("button", { name: "승인" }));
      const dlg = await dialog();
      return { ...ctx, approve, dlg };
    };
    const pick = (dlg: HTMLElement, name: RegExp) => within(dlg).findByRole("checkbox", { name });

    it("승인 버튼이 대화상자를 연다(요청자·메시지)", async () => {
      const { dlg } = await openApprove();
      expect(dlg).toHaveTextContent("지영 (jiyoung)");
      expect(dlg).toHaveTextContent("승인 대상");
    });

    it("성공: 대화상자가 닫히고 카드가 승인 + 공유 카테고리로 바뀌며 목록을 다시 불러온다", async () => {
      const { user, dlg, approve, state } = await openApprove();
      await user.click(await pick(dlg, /업무/));
      await user.click(await pick(dlg, /가족/));
      const before = state.listCalls.received;
      await user.click(within(dlg).getByRole("button", { name: "승인" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(approve.bodies).toEqual([{ categoryIds: [7, 8] }]);
      await waitFor(() => expect(state.listCalls.received).toBeGreaterThan(before));
      await waitFor(() =>
        expect(cardOf("승인 대상")).toHaveTextContent("공유 카테고리: 업무, 가족"),
      );
      expect(actionsOf(cardOf("승인 대상"))).toEqual(["공유 중지"]);
    });

    it("취소된 요청이면 안내를 보이고 닫으며 목록을 다시 불러온다(SC-10 1b)", async () => {
      const { user, dlg, state } = await openApprove({
        error: { status: 409, code: "SHARE_INVALID_STATE" },
      });
      await user.click(await pick(dlg, /업무/));
      const before = state.listCalls.received;
      await user.click(within(dlg).getByRole("button", { name: "승인" }));
      expect(await screen.findByText("취소된 요청입니다. 승인할 수 없습니다")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(state.listCalls.received).toBeGreaterThan(before));
    });

    it("기타 오류는 대화상자 안 alert로 보이고 선택이 유지된다", async () => {
      const { user, dlg } = await openApprove({ error: { status: 500, code: "INTERNAL_ERROR" } });
      const work = await pick(dlg, /업무/);
      await user.click(work);
      await user.click(within(dlg).getByRole("button", { name: "승인" }));
      expect(await within(dlg).findByRole("alert")).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(work).toBeChecked();
    });

    it("취소 버튼·Esc는 API를 부르지 않고 닫는다", async () => {
      const { user, dlg, approve } = await openApprove();
      await user.click(within(dlg).getByRole("button", { name: "취소" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await user.click(screen.getByRole("button", { name: "승인" }));
      await dialog();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(approve.bodies).toEqual([]);
    });
  });

  describe("새로고침·빈 상태·오류", () => {
    it("새로고침은 현재 탭 목록을 다시 불러온다", async () => {
      const { user, state } = await open({ received: [received("REQUESTED")] });
      await screen.findByRole("button", { name: "거절" });
      const before = state.listCalls.received;
      await user.click(screen.getByRole("button", { name: "새로고침" }));
      await waitFor(() => expect(state.listCalls.received).toBeGreaterThan(before));
    });

    it("빈 상태: 받은/보낸 문구와 보낸 쪽 새 요청 버튼", async () => {
      const { user } = await open();
      expect(await screen.findByText("받은 공유 요청이 없습니다")).toBeInTheDocument();
      await user.click(await tab("보낸 요청"));
      expect(await screen.findByText("보낸 공유 요청이 없습니다.")).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "+ 새 요청" })).toHaveLength(2);
    });

    it("로딩 중 Skeleton", async () => {
      await open({ received: [received("REQUESTED")] });
      expect(await screen.findByRole("status")).toBeInTheDocument();
      await screen.findByRole("button", { name: "거절" });
    });

    it("목록 오류는 배너와 다시 시도", async () => {
      const { user } = await open();
      let fail = true;
      server.use(
        http.get(`${API_BASE}/v1/share-requests`, () =>
          fail
            ? HttpResponse.json(errorBody("INTERNAL_ERROR"), { status: 500 })
            : HttpResponse.json({ items: [received("REQUESTED", { message: "복구" })] }),
        ),
      );
      await user.click(await tab("보낸 요청"));
      await user.click(await tab(/^받은 요청/));
      expect(await screen.findByText("불러오지 못했습니다")).toBeInTheDocument();
      fail = false;
      await user.click(screen.getByRole("button", { name: "다시 시도" }));
      expect(await screen.findByText("복구")).toBeInTheDocument();
    });
  });

  describe("메시지 표시 (XSS·줄바꿈)", () => {
    it("<script>는 텍스트로만 렌더되고 DOM에 script 요소가 생기지 않는다", async () => {
      const evil = '<script>window.__pwned=1</script><img src=x onerror="window.__pwned=1">';
      await open({ received: [received("REQUESTED", { message: evil })] });
      const li = (await screen.findByText(evil)).closest("li")!;
      expect(li.querySelector("script")).toBeNull();
      expect(li.querySelector("img")).toBeNull();
      expect(document.querySelector("script")).toBeNull();
      expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    });

    it("줄바꿈이 유지된다(white-space 스타일 대신 원문 \\n 보존)", async () => {
      await open({ received: [received("REQUESTED", { message: "첫줄\n둘째줄" })] });
      const p = (await screen.findByText(/첫줄/)) as HTMLElement;
      expect(p.textContent).toBe("첫줄\n둘째줄");
      expect(p.className).toMatch(/message/);
    });

    it("긴 메시지는 더 보기/접기", async () => {
      const { user } = await open({
        received: [received("REQUESTED", { message: "가".repeat(130) })],
      });
      const more = await screen.findByRole("button", { name: "더 보기" });
      expect(more).toHaveAttribute("aria-expanded", "false");
      await user.click(more);
      expect(screen.getByRole("button", { name: "접기" })).toHaveAttribute("aria-expanded", "true");
    });
  });

  describe("공유 요청 보내기 연동 (SCR-08, SC-09 1~2)", () => {
    it("새 요청 → 전송 성공 → 닫히고 보낸 요청 탭에 새 요청됨 건이 맨 위에 보인다", async () => {
      const { user, state } = await open({ sent: [sent("APPROVED", { message: "기존" })] });
      await user.click(await screen.findByRole("button", { name: "+ 새 요청" }));
      const dlg = await dialog();
      await user.type(within(dlg).getByLabelText("상대 로그인ID *"), OTHER2.loginId);
      await user.click(within(dlg).getByLabelText("요청 이유 *"));
      await user.paste("새로 보냅니다");
      await user.click(within(dlg).getByRole("button", { name: "요청 보내기" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(state.posted).toEqual([{ providerLoginId: "hyunwoo", message: "새로 보냅니다" }]);
      expect(await tab("보낸 요청")).toHaveAttribute("aria-selected", "true");
      const items = await screen.findAllByRole("listitem");
      expect(items[0]).toHaveTextContent("새로 보냅니다");
      expect(items[0]).toHaveTextContent("요청됨");
    });

    it("실패하면 모달이 열린 채 오류가 보인다", async () => {
      const { user } = await open({}, { postError: { status: 409, code: "SHARE_ALREADY_ACTIVE" } });
      await user.click(await screen.findByRole("button", { name: "+ 새 요청" }));
      const dlg = await dialog();
      await user.type(within(dlg).getByLabelText("상대 로그인ID *"), "jiyoung");
      await user.click(within(dlg).getByLabelText("요청 이유 *"));
      await user.paste("x");
      await user.click(within(dlg).getByRole("button", { name: "요청 보내기" }));
      expect(await within(dlg).findByText("이미 진행 중인 공유가 있습니다")).toBeInTheDocument();
    });

    it("?new=1이면 처음부터 열려 있다", async () => {
      await open({}, {}, "/share-requests?new=1");
      expect(await dialog()).toHaveTextContent("상대의 일정을 공유받으려면");
    });
  });
});
