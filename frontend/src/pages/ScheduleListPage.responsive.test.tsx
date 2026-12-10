import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockCategoryServer } from "../test/categories";
import { renderWithProviders } from "../test/renderWithProviders";
import { LIST_FIXTURE, mockScheduleListServer, mockSentRequests } from "../test/scheduleList";
import { mockLoggedInServer } from "../test/session";
import { resetViewport, setViewport } from "../test/viewport";
import { ScheduleListPage } from "./ScheduleListPage";

vi.mock("../features/schedules/ScheduleDetailModal", () => ({
  ScheduleDetailModal: () => null,
}));

async function open(width: number) {
  setViewport(width);
  mockLoggedInServer();
  mockCategoryServer();
  mockSentRequests();
  const srv = mockScheduleListServer(LIST_FIXTURE);
  renderWithProviders(<ScheduleListPage />, { route: "/schedules" });
  await screen.findByText("4건");
  return { srv, user: userEvent.setup() };
}
afterEach(resetViewport);

describe("ScheduleListPage 반응형 (FE-12, WQ-03)", () => {
  it("데스크톱: 필터는 인라인이고 `필터` 버튼이 없으며 체크하면 즉시 쿼리가 간다(불변)", async () => {
    const { srv, user } = await open(1440);
    expect(screen.queryByRole("button", { name: "필터" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "완료" }));
    await waitFor(() => expect(srv.last().getAll("progressStatus")).toEqual(["DONE"]));
  });

  it.each([768, 360])("%ipx: 인라인 필터가 없고 `필터` 버튼으로 시트를 연다", async (w) => {
    const { user } = await open(w);
    expect(screen.queryByRole("form", { name: "일정 필터" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "필터" }));
    const sheet = screen.getByRole("dialog", { name: "필터" });
    expect(within(sheet).getByRole("form", { name: "일정 필터" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "적용" })).toBeInTheDocument();
  });

  it("`적용`을 눌러야 쿼리가 전송되고 시트가 닫힌다(SC-18, WQ-03)", async () => {
    const { srv, user } = await open(360);
    const before = srv.calls.length;
    await user.click(screen.getByRole("button", { name: "필터" }));
    const sheet = screen.getByRole("dialog", { name: "필터" });
    await user.click(within(sheet).getByRole("checkbox", { name: "완료" }));
    await user.click(within(sheet).getByRole("checkbox", { name: "진행 중" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(srv.calls).toHaveLength(before);

    await user.click(within(sheet).getByRole("button", { name: "적용" }));
    await waitFor(() =>
      expect(srv.last().getAll("progressStatus").sort()).toEqual(["DONE", "IN_PROGRESS"]),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/\(필터 적용\)/)).toBeInTheDocument();
  });

  it("Esc로 닫으면 초안은 버려지고 쿼리도 가지 않는다", async () => {
    const { srv, user } = await open(360);
    const before = srv.calls.length;
    await user.click(screen.getByRole("button", { name: "필터" }));
    await user.click(screen.getByRole("checkbox", { name: "완료" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "필터" }));
    expect(screen.getByRole("checkbox", { name: "완료" })).not.toBeChecked();
    expect(srv.calls).toHaveLength(before);
  });

  it("시트를 다시 열면 적용된 값이 초안으로 보이고, 시작일>종료일이면 `적용`이 비활성이다", async () => {
    const { user } = await open(360);
    await user.click(screen.getByRole("button", { name: "필터" }));
    await user.click(screen.getByRole("checkbox", { name: "완료" }));
    await user.click(screen.getByRole("button", { name: "적용" }));
    await user.click(screen.getByRole("button", { name: "필터" }));
    expect(screen.getByRole("checkbox", { name: "완료" })).toBeChecked();
    await user.type(screen.getByLabelText("기간 시작일"), "2026-12-20");
    await user.type(screen.getByLabelText("기간 종료일"), "2026-12-10");
    expect(screen.getByRole("button", { name: "적용" })).toBeDisabled();
  });
});
