import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockCategoryServer } from "../test/categories";
import { mockShareRequestServer } from "../test/detail";
import { API_BASE, errorBody } from "../test/fixtures";
import { renderApp } from "../test/renderWithProviders";
import { mockOccurrenceServer, mockScheduleWriteServer, occ, sched } from "../test/schedules";
import { server } from "../test/server";
import { mockLoggedInServer } from "../test/session";
import { resetViewport, setDesktop, setMobile, setTablet } from "../test/viewport";

// 드래그 기간 변경(FE-13, SC-16). FullCalendar는 모킹하고 CalendarPage가 넘기는 props·콜백으로 검증한다.
interface Delta {
  days: number;
  minutes: number;
}
interface ViewProps {
  occurrences: { scheduleId: number; startDate: string; endDate: string; startTime: string }[];
  draggable?: boolean;
  onEventDrop?: (scheduleId: number, delta: Delta, revert: () => void) => void;
  onRangeChange: (from: string, to: string) => void;
  [k: string]: unknown;
}
const h = vi.hoisted(() => ({ props: undefined as unknown as ViewProps }));

vi.mock("../features/calendar/CalendarView", () => ({
  CalendarView: (props: ViewProps) => {
    h.props = props;
    useEffect(() => {
      h.props.onRangeChange("2026-11-29", "2027-01-09");
    }, []);
    return (
      <div data-testid="cv" data-draggable={String(props.draggable)}>
        {props.occurrences.map((o) => (
          <span key={o.scheduleId} data-testid={`o${o.scheduleId}`}>
            {o.startDate}~{o.endDate} {o.startTime}
          </span>
        ))}
      </div>
    );
  },
}));

const TRIP = occ({ scheduleId: 1, title: "출장", startDate: "2026-12-10", endDate: "2026-12-11" });
const MEET = occ({
  scheduleId: 2,
  title: "미팅",
  allDay: false,
  startDate: "2026-12-09",
  endDate: "2026-12-09",
  startTime: "10:00",
  endTime: "11:00",
});

async function open(w: () => void = setDesktop) {
  w();
  mockLoggedInServer();
  mockCategoryServer();
  mockShareRequestServer([]);
  const occs = mockOccurrenceServer([TRIP, MEET]);
  const writes = mockScheduleWriteServer();
  renderApp("/calendar");
  await screen.findByTestId("o1");
  return { occs, writes };
}
const drop = (id: number, delta: Delta, revert = vi.fn()) => {
  act(() => h.props.onEventDrop!(id, delta, revert));
  return revert;
};

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T03:00:00Z") }));
afterEach(() => {
  vi.useRealTimers();
  resetViewport();
});

describe("CalendarPage 드래그 (FE-13)", () => {
  it("데스크톱에서만 draggable=true, 모바일·태블릿은 false(SC-16, PQ-07)", async () => {
    await open(setDesktop);
    expect(screen.getByTestId("cv")).toHaveAttribute("data-draggable", "true");
    act(() => setTablet());
    expect(screen.getByTestId("cv")).toHaveAttribute("data-draggable", "false");
    act(() => setMobile());
    expect(screen.getByTestId("cv")).toHaveAttribute("data-draggable", "false");
  });

  it("일 뷰에서는 draggable=false", async () => {
    await open();
    await userEvent.setup().click(screen.getByRole("button", { name: "일" }));
    expect(screen.getByTestId("cv")).toHaveAttribute("data-draggable", "false");
  });

  it("목록에 없는 일정이면 PATCH 없이 revert한다", async () => {
    const { writes } = await open();
    const revert = drop(99, { days: 1, minutes: 0 });
    expect(revert).toHaveBeenCalledTimes(1);
    expect(writes.updated).toHaveLength(0);
  });

  it("리사이즈·종일 전환용 prop은 없다(SQ-07)", async () => {
    await open();
    const keys = Object.keys(h.props).map((k) => k.toLowerCase());
    expect(keys.filter((k) => /resiz|allday|duration/.test(k))).toEqual([]);
  });

  it("종일 일정을 1일 옮기면 길이를 유지한 날짜로 PATCH한다(SC-16 1)", async () => {
    const { writes } = await open();
    drop(1, { days: 5, minutes: 0 });
    await waitFor(() => expect(writes.updated).toHaveLength(1));
    expect(writes.updated[0]!.id).toBe(1);
    expect(writes.updated[0]!.body).toMatchObject({
      startDate: "2026-12-15",
      endDate: "2026-12-16",
    });
  });

  it("1일 이동", async () => {
    const { writes } = await open();
    drop(1, { days: 1, minutes: 0 });
    await waitFor(() => expect(writes.updated).toHaveLength(1));
    expect(writes.updated[0]!.body).toMatchObject({
      startDate: "2026-12-11",
      endDate: "2026-12-12",
    });
  });

  it("시간 있는 일정은 시각을 옮기되 길이를 유지한다(SC-16 2)", async () => {
    const { writes } = await open();
    drop(2, { days: 0, minutes: 240 });
    await waitFor(() => expect(writes.updated).toHaveLength(1));
    expect(writes.updated[0]!.id).toBe(2);
    expect(writes.updated[0]!.body).toMatchObject({
      startDate: "2026-12-09",
      endDate: "2026-12-09",
      startTime: "14:00",
      endTime: "15:00",
    });
  });

  it("낙관적 갱신: 응답 전에 새 위치로 보인다", async () => {
    await open();
    server.use(
      http.patch(`${API_BASE}/v1/schedules/:id`, async () => {
        await delay(200);
        return HttpResponse.json(sched({ scheduleId: 1 }));
      }),
    );
    drop(1, { days: 5, minutes: 0 });
    await waitFor(() =>
      expect(screen.getByTestId("o1")).toHaveTextContent("2026-12-15~2026-12-16"),
    );
  });

  it("성공하면 목록을 다시 조회하고 revert는 부르지 않는다", async () => {
    const { occs } = await open();
    const before = occs.calls.length;
    const revert = drop(1, { days: 1, minutes: 0 });
    await waitFor(() => expect(occs.calls.length).toBeGreaterThan(before));
    expect(revert).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("실패하면 revert를 부르고 오류 배너를 보인다(SC-16 1c)", async () => {
    await open();
    server.use(
      http.patch(`${API_BASE}/v1/schedules/:id`, () =>
        HttpResponse.json(errorBody("UNAUTHORIZED"), { status: 401 }),
      ),
    );
    const revert = drop(1, { days: 1, minutes: 0 });
    await waitFor(() => expect(revert).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
