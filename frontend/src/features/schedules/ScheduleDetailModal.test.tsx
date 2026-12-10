import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import { useOccurrences } from "../calendar/useOccurrences";
import { mockCategoryServer } from "../../test/categories";
import { mockDetailServer } from "../../test/detail";
import { makeQueryClient } from "../../test/renderWithProviders";
import { mockOccurrenceServer, mockScheduleWriteServer, occ, sched } from "../../test/schedules";
import { mockLoggedInServer } from "../../test/session";
import { ScheduleDetailModal } from "./ScheduleDetailModal";

// 회차 쿼리를 구독해 완료 토글 뒤 재조회되는지 본다.
function OccurrenceWatcher() {
  useOccurrences("2026-12-01", "2026-12-31");
  return null;
}

async function setup(id = 1) {
  mockLoggedInServer();
  mockCategoryServer();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={makeQueryClient()}>
      <MemoryRouter>
        <AuthProvider>
          <OccurrenceWatcher />
          <ScheduleDetailModal scheduleId={id} onClose={onClose} />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

const btn = (n: string | RegExp) => screen.getByRole("button", { name: n });
const noBtn = (n: string | RegExp) => expect(screen.queryByRole("button", { name: n })).toBeNull();

describe("ScheduleDetailModal (SCR-06, FE-07)", () => {
  it("모든 항목과 진행 상태 라벨을 보여 준다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(
      sched({
        title: "팀 회의",
        memo: "주간 업무 공유",
        categoryName: "업무",
        categoryId: 7,
        progressStatus: "IN_PROGRESS",
      }),
    );
    await setup();
    await screen.findByText("팀 회의");
    const dlg = screen.getByRole("dialog", { name: "일정 상세" });
    expect(within(dlg).getByText("팀 회의")).toBeInTheDocument();
    expect(within(dlg).getByText("진행 중")).toBeInTheDocument();
    expect(within(dlg).getByText("업무", { selector: "dd" })).toBeInTheDocument();
    expect(within(dlg).getByText("2026-12-07 10:00 ~ 11:00")).toBeInTheDocument();
    expect(within(dlg).getByText("없음")).toBeInTheDocument();
    expect(within(dlg).getByText("주간 업무 공유")).toBeInTheDocument();
    expect(within(dlg).queryByText(/모든 회차에 적용/)).toBeNull();
    expect(btn("완료 표시")).toBeInTheDocument();
    expect(btn("수정")).toBeInTheDocument();
    expect(btn("삭제")).toBeInTheDocument();
  });

  it.each([
    ["NOT_STARTED", "시작 전"],
    ["DONE", "완료"],
    ["OVERDUE", "기한 초과 미완료"],
  ] as const)("진행 상태 %s는 %s로 보인다", async (progressStatus, label) => {
    mockOccurrenceServer([]);
    mockDetailServer(sched({ progressStatus }));
    await setup();
    const dlg = await screen.findByRole("dialog");
    expect(await within(dlg).findByText(label, { selector: "span" })).toBeInTheDocument();
  });

  it("종일·여러 날·메모 없음은 `(종일)`·범위·`-`로 보인다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(
      sched({ allDay: true, startTime: null, endTime: null, endDate: "2026-12-09", memo: null }),
    );
    await setup();
    expect(await screen.findByText("2026-12-07 ~ 2026-12-09 (종일)")).toBeInTheDocument();
    expect(screen.getByText("-")).toBeInTheDocument();
  });

  it("반복 일정은 규칙·전체 적용 안내를 보인다(종료일 포함)", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(sched({ recurrence: { frequency: "WEEKLY", untilDate: null } }));
    await setup();
    expect(await screen.findByText("매주 · 종료 없음")).toBeInTheDocument();
    expect(
      screen.getByText(/반복 일정입니다. 수정·삭제·완료는 모든 회차에 적용됩니다/),
    ).toBeInTheDocument();
  });

  it("반복 종료일과 여러 날 시간 지정 기간 문구", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(
      sched({
        recurrence: { frequency: "MONTHLY", untilDate: "2027-06-30" },
        endDate: "2026-12-08",
      }),
    );
    await setup();
    expect(await screen.findByText("매월 · 2027-06-30까지")).toBeInTheDocument();
    expect(screen.getByText("2026-12-07 10:00 ~ 2026-12-08 11:00")).toBeInTheDocument();
  });

  it("로딩 중에는 스켈레톤을 보인다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer();
    await setup();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByText("팀 회의");
  });

  it("완료 표시는 낙관적으로 바로 `완료`·`완료 취소`가 되고 서버 응답 뒤에도 유지된다", async () => {
    mockOccurrenceServer([]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const srv = mockDetailServer(sched(), { gate });
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "완료 표시" }));
    // 서버 응답 전인데 이미 갱신됨
    expect(await screen.findByText("완료", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /완료 취소/ })).toBeInTheDocument();
    release();
    await waitFor(() => expect(srv.puts).toEqual([true]));
    await screen.findByRole("button", { name: "완료 취소" });
    expect(screen.getByText("완료", { selector: "span" })).toBeInTheDocument();
  });

  it("완료 취소는 completed=false로 보내고 서버가 계산한 상태를 보인다", async () => {
    mockOccurrenceServer([]);
    const srv = mockDetailServer(sched({ completed: true, progressStatus: "DONE" }));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "완료 취소" }));
    await screen.findByRole("button", { name: "완료 표시" });
    expect(srv.puts).toEqual([false]);
    await screen.findByText("진행 중", { selector: "span" });
  });

  it("완료 저장이 실패하면 이전 상태로 되돌리고 오류를 보인다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(sched(), { putFail: true });
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "완료 표시" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("불러오지 못했습니다");
    expect(await screen.findByRole("button", { name: "완료 표시" })).toBeEnabled();
    expect(screen.getByText("시작 전", { selector: "span" })).toBeInTheDocument();
  });

  it("완료를 바꾸면 회차 쿼리를 다시 조회한다(반복 일정의 모든 회차 반영, SC-07 2a)", async () => {
    const occSrv = mockOccurrenceServer([occ()]);
    const srv = mockDetailServer(sched({ recurrence: { frequency: "WEEKLY", untilDate: null } }));
    const { user } = await setup();
    await waitFor(() => expect(occSrv.calls).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "완료 표시" }));
    await waitFor(() => expect(occSrv.calls.length).toBeGreaterThanOrEqual(2));
    expect(srv.puts).toEqual([true]);
  });

  it("어느 회차를 눌러도(같은 scheduleId) 같은 일정 상세를 요청한다", async () => {
    mockOccurrenceServer([]);
    const srv = mockDetailServer(sched({ recurrence: { frequency: "WEEKLY", untilDate: null } }));
    await setup(1);
    expect(await screen.findByText("팀 회의")).toBeInTheDocument();
    expect(srv.gets).toBe(1);
  });

  it("수정 버튼은 수정 폼을 열고, 폼을 닫으면 상세로 돌아온다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer();
    mockScheduleWriteServer();
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "수정" }));
    const form = await screen.findByRole("dialog", { name: "일정 수정" });
    expect(within(form).getByLabelText(/제목/)).toHaveValue("팀 회의");
    await user.click(within(form).getByRole("button", { name: "취소" }));
    expect(await screen.findByRole("dialog", { name: "일정 상세" })).toBeInTheDocument();
  });

  it("삭제는 확인 대화상자를 거치고 취소하면 삭제하지 않는다", async () => {
    mockOccurrenceServer([]);
    const srv = mockDetailServer();
    const { user, onClose } = await setup();
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    const confirm = screen.getByRole("alertdialog");
    expect(confirm).toHaveTextContent("삭제하시겠습니까?");
    expect(confirm).not.toHaveTextContent("모든 회차가 삭제됩니다");
    await user.click(within(confirm).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(srv.deletes).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("반복 일정 삭제 확인에는 `모든 회차가 삭제됩니다`가 붙는다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(sched({ recurrence: { frequency: "DAILY", untilDate: null } }));
    const { user } = await setup();
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("모든 회차가 삭제됩니다");
  });

  it("삭제 확인 시 삭제하고 닫으며 회차를 다시 조회한다", async () => {
    const occSrv = mockOccurrenceServer([occ()]);
    const srv = mockDetailServer();
    const { user, onClose } = await setup();
    await waitFor(() => expect(occSrv.calls).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(srv.deletes).toBe(1);
    await waitFor(() => expect(occSrv.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("삭제 실패 시 대화상자에 오류를 보이고 닫지 않는다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(sched(), { deleteFail: true });
    const { user, onClose } = await setup();
    await user.click(await screen.findByRole("button", { name: "삭제" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));
    expect(await within(screen.getByRole("alertdialog")).findByRole("alert")).toHaveTextContent(
      "불러오지 못했습니다",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("공유받은 일정은 제공자 이름·읽기 전용이고 수정·삭제·완료 버튼이 없다(SC-10 5)", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(
      sched({
        providerId: 2,
        providerName: "민수",
        title: "주간 점검",
        recurrence: { frequency: "WEEKLY", untilDate: null },
      }),
    );
    const { user, onClose } = await setup();
    const dlg = await screen.findByRole("dialog", { name: "일정 상세 (공유받은 일정)" });
    expect(within(dlg).getByText(/제공자 민수 · 읽기 전용/)).toBeInTheDocument();
    expect(within(dlg).getByText("주간 점검")).toBeInTheDocument();
    noBtn(/완료/);
    noBtn("수정");
    noBtn("삭제");
    await user.click(screen.getAllByRole("button", { name: "닫기" }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it.each([403, 404])(
    "%i이면 `볼 수 없는 일정입니다`와 닫기를 보인다(SC-13 2a)",
    async (status) => {
      mockOccurrenceServer([]);
      mockDetailServer(sched(), { getFail: status });
      const { user, onClose } = await setup();
      expect(await screen.findByRole("alert")).toHaveTextContent("볼 수 없는 일정입니다");
      noBtn("수정");
      noBtn("다시 시도");
      await user.click(screen.getAllByRole("button", { name: "닫기" }).at(-1)!);
      expect(onClose).toHaveBeenCalled();
    },
  );

  it("그 밖의 조회 오류는 다시 시도를 준다", async () => {
    mockOccurrenceServer([]);
    mockDetailServer(sched(), { getFail: 500 });
    await setup();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(btn("다시 시도")).toBeInTheDocument();
  });
});
