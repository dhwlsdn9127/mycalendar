import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { sched } from "../../test/schedules";
import { formatPeriod, ScheduleList } from "./ScheduleList";

const allDay = { allDay: true, startTime: null as never, endTime: null as never };

describe("formatPeriod", () => {
  it.each([
    [sched({ ...allDay, startDate: "2026-12-05", endDate: "2026-12-05" }), "12/05 종일"],
    [sched({ ...allDay, startDate: "2026-12-01", endDate: "2026-12-02" }), "12/01~12/02 종일"],
    [sched(), "12/07 10:00~11:00"],
    [sched({ endDate: "2026-12-08", endTime: "09:30" }), "12/07 10:00~12/08 09:30"],
  ])("%#", (s, text) => expect(formatPeriod(s)).toBe(text));
});

describe("ScheduleList", () => {
  const setup = (
    schedules = [
      sched(),
      sched({ scheduleId: 2, title: "점검", providerId: 5, providerName: "지영" }),
    ],
  ) => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    render(
      <ScheduleList
        schedules={schedules}
        categoryIds={[1]}
        providerIds={[5]}
        onOpen={onOpen}
        onToggle={onToggle}
      />,
    );
    return { onOpen, onToggle, user: userEvent.setup() };
  };

  it("내 일정은 토글·'내 일정'·카테고리 첫 글자, 공유는 토글 없이 제공자 이름", () => {
    setup();
    const [mine, shared] = screen.getAllByRole("listitem");
    expect(mine).toHaveTextContent("기");
    expect(mine).toHaveTextContent("내 일정");
    expect(within(mine!).getByRole("checkbox", { name: "팀 회의 완료" })).toBeInTheDocument();
    expect(shared).toHaveTextContent("지영");
    expect(within(shared!).queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("체크박스는 반대 값으로 onToggle, 행 버튼은 onOpen을 부른다", async () => {
    const { onOpen, onToggle, user } = setup();
    await user.click(screen.getByRole("checkbox", { name: "팀 회의 완료" }));
    expect(onToggle).toHaveBeenCalledWith(1, true);
    await user.click(screen.getByRole("button", { name: /점검/ }));
    expect(onOpen).toHaveBeenCalledWith(2);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["DAILY", "매일"],
    ["MONTHLY", "매월"],
    ["YEARLY", "매년"],
  ] as const)("%s 반복은 (%s)로 표시", (frequency, label) => {
    setup([sched({ recurrence: { frequency, untilDate: null } })]);
    expect(screen.getByText(`팀 회의 (${label})`)).toBeInTheDocument();
  });
});
