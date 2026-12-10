import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockCategoryServer } from "../test/categories";
import { renderApp } from "../test/renderWithProviders";
import { http, HttpResponse } from "msw";
import { API_BASE } from "../test/fixtures";
import { server } from "../test/server";
import { mockOccurrenceServer, mockScheduleWriteServer, occ } from "../test/schedules";
import { mockLoggedInServer } from "../test/session";
import { mockDetailServer, mockShareRequestServer, sentRequest } from "../test/detail";
import { sched } from "../test/schedules";
import type { ShareRequest } from "../api/types";

// FullCalendar는 jsdom에서 돌리지 않는다. CalendarView를 대체해 CalendarPage가 넘기는 props를 검증한다.
interface ViewProps {
  occurrences: unknown[];
  view: "month" | "week" | "day";
  anchorDate: string;
  onRangeChange: (from: string, to: string) => void;
  onOccurrenceClick: (scheduleId: number, occurrenceDate: string) => void;
  onDateClick: (date: string) => void;
  renderLabel?: unknown;
}
const h = vi.hoisted(() => ({ props: undefined as unknown as ViewProps, mounts: 0 }));
const FIRST = { from: "2026-11-29", to: "2027-01-09" };

vi.mock("../features/calendar/CalendarView", () => ({
  CalendarView: (props: ViewProps) => {
    h.props = props;
    // 실제 FullCalendar처럼 마운트 때 한 번만 화면 범위를 알린다.
    useEffect(() => {
      h.mounts++;
      h.props.onRangeChange("2026-11-29", "2027-01-09");
    }, []);
    return (
      <div data-testid="cv" data-view={props.view} data-anchor={props.anchorDate}>
        {props.occurrences.length}
      </div>
    );
  },
}));

const cv = () => screen.getByTestId("cv");
const day = (s: string) => Math.round(Date.parse(`${s}T00:00:00Z`) / 864e5);
const span = (c: { from: string; to: string }) => day(c.to) - day(c.from) + 1;

async function open(sent: ShareRequest[] = []) {
  mockLoggedInServer();
  mockCategoryServer();
  const share = mockShareRequestServer(sent);
  const utils = renderApp("/calendar");
  await screen.findByTestId("cv");
  return { ...utils, share, user: userEvent.setup() };
}

beforeEach(() => {
  h.mounts = 0;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T03:00:00Z") });
});
afterEach(() => vi.useRealTimers());

describe("CalendarPage (SCR-03, FE-05)", () => {
  it("마운트 시 CalendarView가 준 화면 범위로 occurrences를 조회하고 결과를 넘긴다", async () => {
    const srv = mockOccurrenceServer([occ(), occ({ scheduleId: 2 })]);
    await open();
    await waitFor(() => expect(cv()).toHaveTextContent("2"));
    expect(srv.calls).toEqual([FIRST]);
    expect(cv()).toHaveAttribute("data-view", "month");
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-09");
  });

  it("화면 범위가 바뀌면 그 범위로 다시 조회한다(범위 밖 회차를 클라이언트가 계산하지 않음)", async () => {
    const srv = mockOccurrenceServer([]);
    await open();
    await waitFor(() => expect(srv.calls).toHaveLength(1));
    act(() => h.props.onRangeChange("2026-12-27", "2027-02-06"));
    await waitFor(() => expect(srv.calls).toHaveLength(2));
    expect(srv.calls[1]).toEqual({ from: "2026-12-27", to: "2027-02-06" });
  });

  it("같은 범위를 다시 알려도 중복 요청하지 않고, 모든 요청이 62일 이하다", async () => {
    const srv = mockOccurrenceServer([]);
    await open();
    await waitFor(() => expect(srv.calls).toHaveLength(1));
    act(() => h.props.onRangeChange(FIRST.from, FIRST.to));
    act(() => h.props.onRangeChange("2026-12-07", "2026-12-13"));
    act(() => h.props.onRangeChange("2026-12-09", "2026-12-09"));
    await waitFor(() => expect(srv.calls).toHaveLength(3));
    expect(srv.calls.every((c) => span(c) <= 62)).toBe(true);
    expect(srv.calls.map((c) => [c.from, c.to])).toEqual([
      [FIRST.from, FIRST.to],
      ["2026-12-07", "2026-12-13"],
      ["2026-12-09", "2026-12-09"],
    ]);
  });

  it("월/주/일 전환이 view를 바꾼다", async () => {
    mockOccurrenceServer([]);
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "주" }));
    expect(cv()).toHaveAttribute("data-view", "week");
    await user.click(screen.getByRole("button", { name: "일" }));
    expect(cv()).toHaveAttribute("data-view", "day");
    await user.click(screen.getByRole("button", { name: "월" }));
    expect(cv()).toHaveAttribute("data-view", "month");
  });

  it("이전·다음·오늘이 anchorDate를 view 단위로 옮긴다", async () => {
    mockOccurrenceServer([]);
    const { user } = await open();
    const prev = () => screen.getByRole("button", { name: "이전" });
    const next = () => screen.getByRole("button", { name: "다음" });
    const today = () => screen.getByRole("button", { name: "오늘" });
    const anchor = () => cv().getAttribute("data-anchor")!;

    await user.click(next());
    expect(anchor()).toMatch(/^2027-01-/);
    await user.click(prev());
    await user.click(prev());
    expect(anchor()).toMatch(/^2026-11-/);
    await user.click(today());
    expect(anchor()).toBe("2026-12-09");

    await user.click(screen.getByRole("button", { name: "주" }));
    await user.click(next());
    expect(anchor()).toBe("2026-12-16");
    await user.click(prev());
    await user.click(prev());
    expect(anchor()).toBe("2026-12-02");

    await user.click(screen.getByRole("button", { name: "일" }));
    await user.click(today());
    await user.click(next());
    expect(anchor()).toBe("2026-12-10");
    await user.click(prev());
    await user.click(prev());
    expect(anchor()).toBe("2026-12-08");
  });

  it("월 말일에서 다음 달로 가도 날짜가 넘치지 않는다(문자열 산술)", async () => {
    mockOccurrenceServer([]);
    vi.setSystemTime(new Date("2026-12-31T03:00:00Z"));
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(cv().getAttribute("data-anchor")).toMatch(/^2027-01-(31|01)$/);
    await user.click(screen.getByRole("button", { name: "일" }));
    expect(cv().getAttribute("data-anchor")).toMatch(/^2027-01-/);
  });

  it("기간에 일정이 없으면 안내와 [일정 추가] 버튼이 보이고 모달을 연다", async () => {
    mockOccurrenceServer([]);
    const { user } = await open();
    expect(await screen.findByText(/이 기간에 일정이 없습니다/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "일정 추가" }));
    expect(await screen.findByRole("dialog", { name: "일정 등록" })).toBeInTheDocument();
  });

  it("현재 기간 제목을 보여 준다", async () => {
    mockOccurrenceServer([]);
    await open();
    expect(screen.getByText(/2026년 12월|2026-12/)).toBeInTheDocument();
  });

  it("`일정 추가` 버튼이 등록 모달을 연다", async () => {
    mockOccurrenceServer([]);
    const { user } = await open();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ 일정 추가" }));
    expect(await screen.findByRole("dialog", { name: "일정 등록" })).toBeInTheDocument();
  });

  it("날짜 칸 클릭은 그 날짜가 시작일·종료일로 채워진 등록 모달을 연다", async () => {
    mockOccurrenceServer([]);
    await open();
    act(() => h.props.onDateClick("2026-12-10"));
    const dialog = await screen.findByRole("dialog", { name: "일정 등록" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText(/^시작(일| 날짜)/)).toHaveValue("2026-12-10");
    expect(screen.getByLabelText(/^종료(일| 날짜)/)).toHaveValue("2026-12-10");
  });

  it("일정 저장 성공 시 모달이 닫히고 occurrences를 다시 조회한다", async () => {
    const srv = mockOccurrenceServer([]);
    mockScheduleWriteServer();
    const { user } = await open();
    await waitFor(() => expect(srv.calls).toHaveLength(1));
    act(() => h.props.onDateClick("2026-12-10"));
    await user.type(await screen.findByLabelText(/제목/), "치과");
    await user.click(screen.getByRole("button", { name: /^저장/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(srv.calls.length).toBeGreaterThanOrEqual(2));
    expect(srv.calls.at(-1)).toEqual(FIRST);
  });

  it("CalendarView에 일정 클릭·날짜 클릭 콜백을 넘기며 클릭해도 오류 없이 동작한다", async () => {
    mockOccurrenceServer([]);
    await open();
    expect(typeof h.props.onOccurrenceClick).toBe("function");
    expect(typeof h.props.onDateClick).toBe("function");
    expect(() => act(() => h.props.onOccurrenceClick(1, "2026-12-14"))).not.toThrow();
  });

  it("조회 실패 시 ErrorBanner(role=alert)를 보이고 다시 시도로 복구된다", async () => {
    let fail = true;
    const srv = mockOccurrenceServer([occ()], () =>
      fail ? { status: 500, code: "INTERNAL_ERROR" } : undefined,
    );
    const { user } = await open();
    expect(await screen.findByRole("alert")).toHaveTextContent("불러오지 못했습니다");
    expect(cv()).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(srv.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("조회 중에는 로딩 상태(role=status)를 보이고 끝나면 사라진다", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.get(`${API_BASE}/v1/calendar/occurrences`, async () => {
        await gate;
        return HttpResponse.json({ items: [occ()] });
      }),
    );
    await open();
    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(cv()).toBeInTheDocument(); // 격자는 유지
    release();
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(cv()).toHaveTextContent("1");
  });
});

// FE-07·FE-08 연결. 카테고리 서버 기본값: 기본(1)·업무(7).
const MINE_DEFAULT = occ({ scheduleId: 1, categoryId: 1 });
const MINE_WORK = occ({ scheduleId: 2, categoryId: 7, categoryName: "업무" });
const SHARED = occ({ scheduleId: 3, categoryId: 1, providerId: 2, providerName: "민수" });
const SHARED2 = occ({ scheduleId: 4, categoryId: 1, providerId: 3, providerName: "지영" });
const APPROVED = [
  sentRequest(2, "민수"),
  sentRequest(3, "지영"),
  sentRequest(4, "대기", "REQUESTED"),
];
const check = (name: string | RegExp) => screen.getByRole("checkbox", { name });

describe("CalendarPage 일정 상세 (FE-07)", () => {
  it("일정을 누르면 상세 모달이 열리고, 같은 일정의 어느 회차든 같은 상세다", async () => {
    mockOccurrenceServer([occ()]);
    const srv = mockDetailServer(sched({ recurrence: { frequency: "WEEKLY", untilDate: null } }));
    const { user } = await open();
    act(() => h.props.onOccurrenceClick(1, "2026-12-14"));
    expect(await screen.findByText("팀 회의")).toBeInTheDocument();
    expect(screen.getByText("매주 · 종료 없음")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "닫기" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => h.props.onOccurrenceClick(1, "2026-12-21"));
    expect(await screen.findByText("매주 · 종료 없음")).toBeInTheDocument();
    expect(srv.gets).toBeGreaterThanOrEqual(1);
  });

  it("공유 종료 뒤 열어 둔 일정(403)은 `볼 수 없는 일정입니다`", async () => {
    mockOccurrenceServer([SHARED]);
    mockDetailServer(sched(), { getFail: 403 });
    await open(APPROVED);
    act(() => h.props.onOccurrenceClick(3, "2026-12-10"));
    expect(await screen.findByText("볼 수 없는 일정입니다")).toBeInTheDocument();
  });

  it("상세에서 삭제하면 모달이 닫히고 회차를 다시 조회한다", async () => {
    const srv = mockOccurrenceServer([MINE_DEFAULT]);
    mockDetailServer();
    const { user } = await open();
    await waitFor(() => expect(srv.calls).toHaveLength(1));
    act(() => h.props.onOccurrenceClick(1, "2026-12-10"));
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(srv.calls.length).toBeGreaterThanOrEqual(2));
  });
});

describe("CalendarPage 필터 (FE-08, SC-15)", () => {
  it("처음에는 모든 카테고리·제공자가 선택돼 있고 받은 회차가 전부 보인다", async () => {
    mockOccurrenceServer([MINE_DEFAULT, MINE_WORK, SHARED, SHARED2]);
    await open(APPROVED);
    await waitFor(() => expect(cv()).toHaveTextContent("4"));
    await screen.findByRole("checkbox", { name: "민수" });
    for (const cb of screen.getAllByRole("checkbox")) expect(cb).toBeChecked();
    // APPROVED만 제공자가 된다(REQUESTED 제외)
    expect(screen.queryByRole("checkbox", { name: "대기" })).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  });

  it("카테고리 체크 해제는 서버 재요청 없이 즉시 그 카테고리 일정만 숨긴다", async () => {
    const srv = mockOccurrenceServer([MINE_DEFAULT, MINE_WORK, SHARED]);
    const { user, share } = await open(APPROVED);
    await waitFor(() => expect(cv()).toHaveTextContent("3"));
    await screen.findByRole("checkbox", { name: "민수" });
    const before = { occ: srv.calls.length, share: share.sentCalls };
    await user.click(check("업무"));
    expect(cv()).toHaveTextContent("2");
    expect(check("업무")).not.toBeChecked();
    // 공유 일정은 categoryId가 같아도 카테고리 해제의 영향이 없다
    await user.click(check("기본"));
    expect(cv()).toHaveTextContent("1");
    expect(srv.calls).toHaveLength(before.occ);
    expect(share.sentCalls).toBe(before.share);
    await user.click(check("기본"));
    expect(cv()).toHaveTextContent("2");
  });

  it("제공자 체크 해제는 서버 재요청 없이 즉시 그 제공자 일정만 숨긴다", async () => {
    const srv = mockOccurrenceServer([MINE_DEFAULT, SHARED, SHARED2]);
    const { user } = await open(APPROVED);
    await waitFor(() => expect(cv()).toHaveTextContent("3"));
    const n = srv.calls.length;
    await user.click(await screen.findByRole("checkbox", { name: "지영" }));
    expect(cv()).toHaveTextContent("2");
    await user.click(check("민수"));
    expect(cv()).toHaveTextContent("1");
    expect(srv.calls).toHaveLength(n);
  });

  it("모든 체크를 해제하면 안내 문구를 보이고 아무 일정도 넘기지 않는다(4a)", async () => {
    mockOccurrenceServer([MINE_DEFAULT, MINE_WORK, SHARED]);
    const { user } = await open(APPROVED);
    await waitFor(() => expect(cv()).toHaveTextContent("3"));
    await user.click(await screen.findByRole("checkbox", { name: "민수" }));
    await user.click(check("지영"));
    await user.click(check("기본"));
    expect(screen.queryByText("표시할 카테고리·제공자를 선택하세요")).toBeNull();
    await user.click(check("업무"));
    expect(screen.getByText("표시할 카테고리·제공자를 선택하세요")).toBeInTheDocument();
    expect(cv()).toHaveTextContent("0");
    await user.click(check("업무"));
    expect(screen.queryByText("표시할 카테고리·제공자를 선택하세요")).toBeNull();
  });

  it("체크 상태는 뷰 전환·기간 이동 중에도 유지된다(4b)", async () => {
    const srv = mockOccurrenceServer([MINE_DEFAULT, MINE_WORK]);
    const { user } = await open();
    await waitFor(() => expect(cv()).toHaveTextContent("2"));
    await user.click(await screen.findByRole("checkbox", { name: "업무" }));
    await user.click(screen.getByRole("button", { name: "주" }));
    await user.click(screen.getByRole("button", { name: "다음" }));
    act(() => h.props.onRangeChange("2026-12-14", "2026-12-20"));
    await waitFor(() => expect(srv.calls.length).toBeGreaterThanOrEqual(2));
    expect(check("업무")).not.toBeChecked();
    await waitFor(() => expect(cv()).toHaveTextContent("1"));
  });

  it("공유 제공자가 없으면 `공유받는 일정이 없습니다` 안내와 [공유 요청하기] 링크를 보인다", async () => {
    mockOccurrenceServer([MINE_DEFAULT]);
    await open([sentRequest(2, "민수", "REJECTED")]);
    expect(await screen.findByText(/공유받는 일정이 없습니다/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "공유 요청하기" })).toHaveAttribute(
      "href",
      "/share-requests",
    );
  });

  it("선택 대상은 있으나 걸러진 결과가 없으면 `이 기간에 일정이 없습니다`", async () => {
    mockOccurrenceServer([MINE_WORK]);
    const { user } = await open();
    await waitFor(() => expect(cv()).toHaveTextContent("1"));
    expect(screen.queryByText(/이 기간에 일정이 없습니다/)).toBeNull();
    await user.click(await screen.findByRole("checkbox", { name: "업무" }));
    expect(screen.getByText(/이 기간에 일정이 없습니다/)).toBeInTheDocument();
    expect(screen.queryByText("표시할 카테고리·제공자를 선택하세요")).toBeNull();
  });

  it("CalendarView에 카테고리·제공자 색 순번을 넘긴다", async () => {
    mockOccurrenceServer([MINE_DEFAULT]);
    await open(APPROVED);
    await screen.findByRole("checkbox", { name: "민수" });
    const ix = (
      h.props as unknown as {
        colorIndex: { categories: Map<number, number>; providers: Map<number, number> };
      }
    ).colorIndex;
    expect(ix.categories.get(1)).toBe(0);
    expect(ix.categories.get(7)).toBe(1);
    expect(ix.providers.get(2)).toBe(0);
    expect(ix.providers.get(3)).toBe(1);
  });
});
