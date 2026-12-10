import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { mockCategoryServer } from "../../test/categories";
import { renderWithProviders } from "../../test/renderWithProviders";
import { mockSentRequests } from "../../test/scheduleList";
import { mockLoggedInServer } from "../../test/session";
import { ScheduleFilter } from "./ScheduleFilter";
import { EMPTY_FILTER, type ScheduleFilterState } from "./useScheduleList";

let latest: ScheduleFilterState = EMPTY_FILTER;
function Host({ init = EMPTY_FILTER }: { init?: ScheduleFilterState }) {
  const [v, setV] = useState(init);
  return (
    <ScheduleFilter
      value={v}
      onChange={(n) => {
        latest = n;
        setV(n);
      }}
    />
  );
}
async function setup(init?: ScheduleFilterState) {
  mockLoggedInServer();
  mockCategoryServer();
  mockSentRequests();
  renderWithProviders(<Host init={init} />);
  await screen.findByRole("checkbox", { name: "지영" });
  await screen.findByRole("checkbox", { name: "업무" });
  return userEvent.setup();
}

describe("ScheduleFilter (SCR-04)", () => {
  it("선택지: 내 일정+승인 제공자, 내 카테고리, 진행 상태 4종", async () => {
    await setup();
    for (const n of [
      "내 일정",
      "지영",
      "철수",
      "기본",
      "업무",
      "시작 전",
      "진행 중",
      "완료",
      "기한 초과 미완료",
    ])
      expect(screen.getByRole("checkbox", { name: n })).not.toBeChecked();
  });

  it("체크박스는 토글되고 다시 누르면 해제된다", async () => {
    const user = await setup();
    await user.click(screen.getByRole("checkbox", { name: "지영" }));
    await user.click(screen.getByRole("checkbox", { name: "업무" }));
    await user.click(screen.getByRole("checkbox", { name: "시작 전" }));
    expect(latest).toMatchObject({ providerIds: [2], categoryIds: [7], statuses: ["NOT_STARTED"] });
    await user.click(screen.getByRole("checkbox", { name: "지영" }));
    expect(latest.providerIds).toEqual([]);
  });

  it("역전된 기간은 오류 문구와 aria-invalid, 정상이면 없다", async () => {
    const user = await setup({ ...EMPTY_FILTER, from: "2026-12-20", to: "2026-12-10" });
    expect(screen.getByRole("alert")).toHaveTextContent("시작일이 종료일보다 늦을 수 없습니다");
    expect(screen.getByLabelText("기간 시작일")).toHaveAttribute("aria-invalid", "true");
    await user.clear(screen.getByLabelText("기간 시작일"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("조건 초기화는 조건이 있을 때만 활성이고 EMPTY로 돌린다", async () => {
    const user = await setup({ ...EMPTY_FILTER, mine: true, statuses: ["DONE"] });
    await user.click(screen.getByRole("button", { name: "조건 초기화" }));
    expect(latest).toEqual(EMPTY_FILTER);
    expect(screen.getByRole("button", { name: "조건 초기화" })).toBeDisabled();
  });
});
