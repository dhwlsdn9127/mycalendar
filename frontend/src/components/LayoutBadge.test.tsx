import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY, mockCategoryServer } from "../test/categories";
import { renderApp } from "../test/renderWithProviders";
import { mockLoggedInServer } from "../test/session";
import { mockShareServer, received, sent } from "../test/shareRequests";

async function open(items: Parameters<typeof mockShareServer>[0], opts = {}) {
  mockLoggedInServer();
  mockCategoryServer([DEFAULT_CATEGORY]);
  const state = mockShareServer(items, opts);
  renderApp("/categories");
  await screen.findByRole("navigation", { name: "주 메뉴" });
  return state;
}
const link = () => screen.getByRole("link", { name: /^공유 요청/ });

describe("Layout 내비 공유 요청 배지 (WQ-04)", () => {
  it("받은 REQUESTED 건수만 aria-label '공유 요청 N건'으로 보인다", async () => {
    await open({
      received: [
        received("REQUESTED"),
        received("REQUESTED"),
        received("APPROVED"),
        received("REJECTED"),
      ],
      sent: [sent("REQUESTED")],
    });
    const badge = await screen.findByRole("img", { name: "공유 요청 2건" });
    expect(badge).toHaveTextContent("2");
    expect(link()).toContainElement(badge);
  });

  it("0건이면 배지가 없다", async () => {
    const state = await open({ received: [received("APPROVED")] });
    await waitFor(() => expect(state.listCalls.received).toBeGreaterThan(0));
    expect(screen.queryByRole("img", { name: /^공유 요청 \d+건$/ })).not.toBeInTheDocument();
    expect(link()).toHaveTextContent(/^공유 요청$/);
  });

  it("99건 초과는 99+로 줄이되 aria-label은 실제 건수", async () => {
    await open({ received: Array.from({ length: 100 }, () => received("REQUESTED")) });
    const badge = await screen.findByRole("img", { name: "공유 요청 100건" });
    expect(badge).toHaveTextContent("99+");
  });

  it("목록 조회 실패 시 배지를 숨긴다", async () => {
    const state = await open({}, { listError: true });
    await waitFor(() => expect(state.listCalls.received).toBeGreaterThan(0));
    expect(screen.queryByRole("img", { name: /^공유 요청 \d+건$/ })).not.toBeInTheDocument();
  });
});
