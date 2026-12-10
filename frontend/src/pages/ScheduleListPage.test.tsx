import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { mockCategoryServer } from "../test/categories";
import { API_BASE } from "../test/fixtures";
import { renderWithProviders } from "../test/renderWithProviders";
import {
  LIST_FIXTURE,
  mockScheduleListServer,
  mockSentRequests,
  sentRequest,
} from "../test/scheduleList";
import { mockScheduleWriteServer } from "../test/schedules";
import { server } from "../test/server";
import { mockLoggedInServer } from "../test/session";
import { ScheduleListPage } from "./ScheduleListPage";

vi.mock("../features/schedules/ScheduleDetailModal", () => ({
  ScheduleDetailModal: ({ scheduleId, onClose }: { scheduleId: number; onClose: () => void }) => (
    <div role="dialog" aria-label="상세 모달">
      상세 {scheduleId}
      <button onClick={onClose}>닫기</button>
    </div>
  ),
}));

async function open(items = LIST_FIXTURE, opts: Parameters<typeof mockScheduleListServer>[1] = {}) {
  mockLoggedInServer();
  mockCategoryServer();
  mockSentRequests();
  const srv = mockScheduleListServer(items, opts);
  renderWithProviders(<ScheduleListPage />, { route: "/schedules" });
  await screen.findByText("월간 정산").catch(() => undefined);
  return { srv, user: userEvent.setup() };
}
const row = (title: string) => screen.getByText(title, { exact: false }).closest("li")!;
const filter = () => within(screen.getByRole("form", { name: "일정 필터" }));

describe("ScheduleListPage (SCR-04, FE-09)", () => {
  it("조건 없이 열면 정렬 기본값만 보내고 전체를 보인다(SC-14 1a)", async () => {
    const { srv } = await open();
    expect([...srv.calls[0]!.keys()].sort()).toEqual(["order", "sort"]);
    expect(srv.calls[0]!.get("sort")).toBe("start");
    expect(srv.calls[0]!.get("order")).toBe("asc");
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("4건")).toBeInTheDocument();
  });

  it("행: 첫 글자 아이콘·제목·반복 주기·기간·제공자·진행 상태(SCR-04)", async () => {
    await open();
    const team = row("팀 회의");
    expect(team).toHaveTextContent("업");
    expect(team).toHaveTextContent("팀 회의 (매주)");
    expect(team).toHaveTextContent("12/07 10:00~11:00");
    expect(team).toHaveTextContent("내 일정");
    expect(team).toHaveTextContent("진행 중");
    expect(row("치과 예약")).toHaveTextContent("12/05 종일");
    expect(row("치과 예약")).toHaveTextContent("기한 초과 미완료");
    expect(row("월간 정산")).toHaveTextContent("12/01~12/02 종일");
    expect(row("주간 점검")).toHaveTextContent("지영");
  });

  it("반복 일정은 1건으로 보인다(SC-05 2)", async () => {
    await open();
    expect(screen.getAllByText(/팀 회의/)).toHaveLength(1);
  });

  it("필터 → 쿼리: 제공자(내 일정 포함)·카테고리·진행 상태·기간이 AND로 전송된다(SC-14 1~3)", async () => {
    const { srv, user } = await open();
    await filter().findByRole("checkbox", { name: "지영" });
    await user.click(filter().getByRole("checkbox", { name: "내 일정" }));
    await user.click(filter().getByRole("checkbox", { name: "지영" }));
    await user.click(filter().getByRole("checkbox", { name: "철수" }));
    await waitFor(() => expect(srv.last().get("mine")).toBe("true"));
    expect(srv.last().getAll("providerId")).toEqual(["2", "3"]);

    await user.click(await filter().findByRole("checkbox", { name: "업무" }));
    await user.click(filter().getByRole("checkbox", { name: "진행 중" }));
    await user.click(filter().getByRole("checkbox", { name: "기한 초과 미완료" }));
    await waitFor(() =>
      expect(srv.last().getAll("progressStatus")).toEqual(["IN_PROGRESS", "OVERDUE"]),
    );
    expect(srv.last().getAll("categoryId")).toEqual(["7"]);

    await user.type(filter().getByLabelText("기간 시작일"), "2026-12-10");
    await user.type(filter().getByLabelText("기간 종료일"), "2026-12-16");
    await waitFor(() => expect(srv.last().get("from")).toBe("2026-12-10"));
    const q = srv.last();
    expect(q.get("to")).toBe("2026-12-16");
    expect(q.get("mine")).toBe("true");
    expect(q.getAll("providerId")).toEqual(["2", "3"]);
    expect(q.getAll("categoryId")).toEqual(["7"]);
    expect(q.getAll("progressStatus")).toEqual(["IN_PROGRESS", "OVERDUE"]);
  });

  it("제공자 선택지는 승인 제공자만이고 '내 일정'이 있다(SC-14 1b)", async () => {
    mockLoggedInServer();
    mockCategoryServer();
    mockSentRequests([
      sentRequest(2, "지영"),
      sentRequest(3, "철수", "REQUESTED"),
      sentRequest(4, "민호", "STOPPED"),
    ]);
    mockScheduleListServer([]);
    renderWithProviders(<ScheduleListPage />);
    await filter().findByRole("checkbox", { name: "지영" });
    expect(filter().getByRole("checkbox", { name: "내 일정" })).toBeInTheDocument();
    expect(filter().queryByRole("checkbox", { name: "철수" })).not.toBeInTheDocument();
    expect(filter().queryByRole("checkbox", { name: "민호" })).not.toBeInTheDocument();
  });

  it("시작일 > 종료일이면 오류 문구를 보이고 기간을 서버에 보내지 않는다(SC-14 1b·2a)", async () => {
    const { srv, user } = await open();
    await user.type(filter().getByLabelText("기간 시작일"), "2026-12-20");
    await user.type(filter().getByLabelText("기간 종료일"), "2026-12-10");
    expect(await screen.findByText(/시작일이 종료일보다 늦을 수 없습니다/)).toBeInTheDocument();
    await waitFor(() => expect(srv.calls.length).toBeGreaterThan(0));
    expect(srv.calls.every((c) => !c.has("from") && !c.has("to"))).toBe(true);
  });

  it("조건 초기화는 모든 조건을 지우고 기본 요청으로 돌아간다", async () => {
    const { srv, user } = await open();
    const reset = filter().getByRole("button", { name: "조건 초기화" });
    expect(reset).toBeDisabled();
    await user.click(filter().getByRole("checkbox", { name: "내 일정" }));
    await user.click(filter().getByRole("checkbox", { name: "완료" }));
    await waitFor(() => expect(srv.last().getAll("progressStatus")).toEqual(["DONE"]));
    await user.click(reset);
    await waitFor(() => expect(srv.last().has("mine")).toBe(false));
    expect(srv.last().has("progressStatus")).toBe(false);
    expect(filter().getByRole("checkbox", { name: "내 일정" })).not.toBeChecked();
  });

  it("(P1) 정렬 '종료 일시 내림차순'을 고르면 sort=end&order=desc를 보낸다(SC-14 4)", async () => {
    const { srv, user } = await open();
    await user.selectOptions(screen.getByLabelText("정렬"), "end");
    await user.selectOptions(screen.getByLabelText("정렬 방향"), "desc");
    await waitFor(() => expect(srv.last().get("sort")).toBe("end"));
    expect(srv.last().get("order")).toBe("desc");
  });

  it("완료 토글은 내 일정에만 있고 공유받은 일정 행에는 없다(SC-07 2b)", async () => {
    await open();
    expect(
      within(row("월간 정산")).getByRole("checkbox", { name: "월간 정산 완료" }),
    ).toBeChecked();
    expect(within(row("주간 점검")).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("checkbox", { name: /완료$/ }).filter((c) => c.closest("li")),
    ).toHaveLength(3);
  });

  it("완료 토글은 낙관적으로 '완료'가 되고 저장 후에도 유지된다(SC-07 2)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { srv, user } = await open(LIST_FIXTURE, { gate });
    await user.click(screen.getByRole("checkbox", { name: "팀 회의 완료" }));
    expect(screen.getByRole("checkbox", { name: "팀 회의 완료" })).toBeChecked();
    expect(row("팀 회의")).toHaveTextContent("완료");
    expect(srv.completions).toEqual([{ id: 3, completed: true }]);
    release();
    await waitFor(() => expect(srv.calls.length).toBeGreaterThan(1));
    expect(row("팀 회의")).toHaveTextContent("완료");
  });

  it("완료 취소는 completed=false를 보낸다(SC-07 4)", async () => {
    const { srv, user } = await open();
    await user.click(screen.getByRole("checkbox", { name: "월간 정산 완료" }));
    await waitFor(() => expect(srv.completions).toEqual([{ id: 1, completed: false }]));
    await waitFor(() => expect(row("월간 정산")).toHaveTextContent("진행 중"));
  });

  it("완료 저장이 실패하면 토글을 되돌리고 오류 배너를 보인다", async () => {
    const { user } = await open(LIST_FIXTURE, {
      completionFail: { status: 500, code: "INTERNAL_ERROR" },
    });
    await user.click(screen.getByRole("checkbox", { name: "팀 회의 완료" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "팀 회의 완료" })).not.toBeChecked(),
    );
    expect(row("팀 회의")).toHaveTextContent("진행 중");
  });

  it("일정이 하나도 없으면 안내와 [일정 추가]를 보인다", async () => {
    mockLoggedInServer();
    mockCategoryServer();
    mockSentRequests();
    mockScheduleListServer([]);
    renderWithProviders(<ScheduleListPage />);
    expect(await screen.findByText(/아직 일정이 없습니다/)).toBeInTheDocument();
    expect(screen.queryByText("0건")).not.toBeInTheDocument();
  });

  it("필터 결과가 없으면 '조건에 맞는 일정이 없습니다'와 조건 초기화를 보인다", async () => {
    const { srv, user } = await open();
    srv.items = [];
    await user.click(filter().getByRole("checkbox", { name: "완료" }));
    expect(await screen.findByText(/조건에 맞는 일정이 없습니다/)).toBeInTheDocument();
    srv.items = LIST_FIXTURE;
    const reset = screen.getAllByRole("button", { name: "조건 초기화" });
    await user.click(reset[reset.length - 1]!);
    expect(await screen.findByText("월간 정산")).toBeInTheDocument();
  });

  it("조회 실패면 ErrorBanner를 보이고 다시 시도하면 목록이 나온다", async () => {
    let fail = true;
    const { user } = await open(LIST_FIXTURE, {
      listFail: () => (fail ? { status: 500, code: "INTERNAL_ERROR" } : undefined),
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("불러오지 못했습니다");
    fail = false;
    await user.click(within(alert).getByRole("button"));
    expect(await screen.findByText("월간 정산")).toBeInTheDocument();
  });

  it("로딩 중에는 Skeleton을 보인다", async () => {
    mockLoggedInServer();
    mockCategoryServer();
    mockSentRequests();
    server.use(http.get(`${API_BASE}/v1/schedules`, () => new Promise(() => {})));
    renderWithProviders(<ScheduleListPage />);
    expect(await screen.findByRole("status")).toHaveAttribute("aria-busy", "true");
  });

  it("행을 누르면 상세 모달이 해당 scheduleId로 열리고 닫힌다(→SCR-06)", async () => {
    const { user } = await open();
    await user.click(within(row("치과 예약")).getByRole("button"));
    expect(screen.getByRole("dialog", { name: "상세 모달" })).toHaveTextContent("상세 2");
    await user.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("[일정 추가] → 등록 폼 모달, 저장하면 닫히고 목록을 다시 조회한다(→SCR-05)", async () => {
    const { srv, user } = await open();
    mockScheduleWriteServer();
    const before = srv.calls.length;
    await user.click(screen.getByRole("button", { name: /일정 추가/ }));
    const dialog = await screen.findByRole("dialog", { name: "일정 등록" });
    await user.type(within(dialog).getByLabelText(/제목/), "신규");
    await user.click(within(dialog).getByRole("button", { name: /^저장/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(srv.calls.length).toBeGreaterThan(before));
  });
});
