import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockCategoryServer } from "../test/categories";
import { renderApp } from "../test/renderWithProviders";
import { mockOccurrenceServer, occ } from "../test/schedules";
import { mockLoggedInServer } from "../test/session";
import { mockShareRequestServer } from "../test/detail";
import { resetViewport, setViewport } from "../test/viewport";

// 반응형(FE-12, SC-18). 캘린더 본체는 FullCalendar라 모킹하고 CalendarPage가 넘기는 props로 검증한다.
interface ViewProps {
  occurrences: unknown[];
  view: "month" | "week" | "day";
  anchorDate: string;
  breakpoint?: "mobile" | "tablet" | "desktop";
  onRangeChange: (from: string, to: string) => void;
  onDateClick: (date: string) => void;
}
const h = vi.hoisted(() => ({ props: undefined as unknown as ViewProps }));

vi.mock("../features/calendar/CalendarView", () => ({
  CalendarView: (props: ViewProps) => {
    h.props = props;
    useEffect(() => {
      h.props.onRangeChange("2026-11-29", "2027-01-09");
    }, []);
    return (
      <div
        data-testid="cv"
        data-view={props.view}
        data-anchor={props.anchorDate}
        data-bp={props.breakpoint}
      >
        {props.occurrences.length}
      </div>
    );
  },
}));

const cv = () => screen.getByTestId("cv");
const OCCS = [occ(), occ({ scheduleId: 2, categoryId: 7, categoryName: "업무" })];

async function open(width: number) {
  setViewport(width);
  mockLoggedInServer();
  mockCategoryServer();
  mockShareRequestServer([]);
  mockOccurrenceServer(OCCS);
  const utils = renderApp("/calendar");
  await screen.findByTestId("cv");
  await waitFor(() => expect(cv()).toHaveTextContent("2"));
  return { ...utils, user: userEvent.setup() };
}

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T03:00:00Z") }));
afterEach(() => {
  vi.useRealTimers();
  resetViewport();
});

describe("CalendarPage 반응형 (FE-12)", () => {
  it.each([
    [360, "mobile", "day"],
    [767, "mobile", "day"],
    [768, "tablet", "month"],
    [1023, "tablet", "month"],
    [1024, "desktop", "month"],
    [1440, "desktop", "month"],
  ] as const)("%ipx: breakpoint=%s, 첫 진입 뷰=%s(SC-18 1)", async (w, bp, view) => {
    await open(w);
    expect(cv()).toHaveAttribute("data-bp", bp);
    expect(cv()).toHaveAttribute("data-view", view);
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-09");
  });

  it("모바일에서 사용자가 뷰를 바꾸면 폭이 바뀌어도 유지한다", async () => {
    const { user } = await open(360);
    await user.click(screen.getByRole("button", { name: "월" }));
    expect(cv()).toHaveAttribute("data-view", "month");
    setViewport(800);
    expect(cv()).toHaveAttribute("data-bp", "tablet");
    expect(cv()).toHaveAttribute("data-view", "month");
    await user.click(screen.getByRole("button", { name: "주" }));
    setViewport(360);
    expect(cv()).toHaveAttribute("data-view", "week");
  });

  it("이전·다음이 일 뷰에서 하루씩 옮긴다(SC-18 2)", async () => {
    const { user } = await open(360);
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-10");
    await user.click(screen.getByRole("button", { name: "이전" }));
    await user.click(screen.getByRole("button", { name: "이전" }));
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-08");
  });

  it("모바일 월 뷰에서 날짜를 누르면 그 날의 일 뷰로 간다(등록 폼은 열리지 않음, SC-18 3, SQ-09)", async () => {
    const { user } = await open(360);
    await user.click(screen.getByRole("button", { name: "월" }));
    act(() => h.props.onDateClick("2026-12-25"));
    expect(cv()).toHaveAttribute("data-view", "day");
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-25");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("모바일 일 뷰의 날짜 클릭은 그 날짜로 등록 폼을 연다", async () => {
    await open(360);
    act(() => h.props.onDateClick("2026-12-25"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(cv()).toHaveAttribute("data-view", "day");
  });

  it.each([768, 1440])("%ipx 월 뷰의 날짜 클릭은 기존대로 등록 폼을 연다", async (w) => {
    await open(w);
    act(() => h.props.onDateClick("2026-12-25"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(cv()).toHaveAttribute("data-view", "month");
    expect(cv()).toHaveAttribute("data-anchor", "2026-12-09");
  });

  describe("필터 (WQ-03: 캘린더는 즉시 반영)", () => {
    it("데스크톱은 사이드바 인라인, `필터` 버튼 없음", async () => {
      await open(1440);
      expect(screen.getByRole("checkbox", { name: /업무/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "필터" })).not.toBeInTheDocument();
    });

    it.each([768, 360])(
      "%ipx는 `필터` 버튼으로 시트를 열고, 체크가 즉시 반영된다(SC-18 4)",
      async (w) => {
        const { user } = await open(w);
        expect(screen.queryByRole("checkbox", { name: /업무/ })).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "필터" }));
        const sheet = screen.getByRole("dialog", { name: "필터" });
        await user.click(await within(sheet).findByRole("checkbox", { name: /업무/ }));
        expect(cv()).toHaveTextContent("1");
        expect(within(sheet).queryByRole("button", { name: "적용" })).not.toBeInTheDocument();
        await user.click(within(sheet).getByRole("checkbox", { name: /업무/ }));
        expect(cv()).toHaveTextContent("2");
      },
    );

    it("Esc로 시트를 닫아도 선택은 유지되고 `필터` 버튼으로 포커스가 돌아온다", async () => {
      const { user } = await open(360);
      const btn = screen.getByRole("button", { name: "필터" });
      await user.click(btn);
      await user.click(await screen.findByRole("checkbox", { name: /업무/ }));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(btn).toHaveFocus();
      expect(cv()).toHaveTextContent("1");
    });

    it("시트를 연 채 데스크톱으로 넓히면 인라인 필터로 바뀐다(선택 유지)", async () => {
      const { user } = await open(360);
      await user.click(screen.getByRole("button", { name: "필터" }));
      await user.click(await screen.findByRole("checkbox", { name: /업무/ }));
      await user.keyboard("{Escape}");
      setViewport(1440);
      expect(await screen.findByRole("checkbox", { name: /업무/ })).not.toBeChecked();
      expect(cv()).toHaveTextContent("1");
    });
  });
});
