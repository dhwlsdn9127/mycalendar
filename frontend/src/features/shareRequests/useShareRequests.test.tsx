import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "../auth/AuthProvider";
import { makeQueryClient } from "../../test/renderWithProviders";
import { mockLoggedInServer } from "../../test/session";
import { OTHER, OTHER2, mockShareServer, received, sent } from "../../test/shareRequests";
import {
  useApprovedProviders,
  useReceivedRequestedCount,
  useShareRequests,
} from "./useShareRequests";

function wrap() {
  mockLoggedInServer();
  const client = makeQueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthProvider>{children}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("useShareRequests 훅", () => {
  it("useShareRequests(box)는 해당 box 목록을 가져온다", async () => {
    const w = wrap();
    const state = mockShareServer({ received: [received("REQUESTED")], sent: [] });
    const { result } = renderHook(() => useShareRequests("received"), { wrapper: w });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(state.listCalls).toEqual({ received: 1, sent: 0 });
  });

  it("useApprovedProviders는 보낸 요청 중 APPROVED만, 같은 제공자는 한 번만 추린다", async () => {
    const w = wrap();
    mockShareServer({
      sent: [
        sent("APPROVED", { provider: OTHER2 }),
        sent("REQUESTED"),
        sent("REJECTED"),
        sent("CANCELED"),
        sent("STOPPED"),
        sent("UNSUBSCRIBED"),
        sent("APPROVED", { provider: OTHER }),
        sent("APPROVED", { provider: OTHER }),
      ],
    });
    const { result } = renderHook(() => useApprovedProviders(), { wrapper: w });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isError).toBe(false);
    expect(result.current.providers).toEqual([
      { id: OTHER.userId, name: OTHER.name },
      { id: OTHER2.userId, name: OTHER2.name },
    ]);
  });

  it("useApprovedProviders: 목록이 비면 빈 배열, 실패하면 isError", async () => {
    const w = wrap();
    mockShareServer({}, { listError: true });
    const { result } = renderHook(() => useApprovedProviders(), { wrapper: w });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.providers).toEqual([]);
  });

  it("useReceivedRequestedCount는 받은 요청 중 REQUESTED만 센다", async () => {
    const w = wrap();
    mockShareServer({
      received: [
        received("REQUESTED"),
        received("REQUESTED"),
        received("APPROVED"),
        received("REJECTED"),
      ],
    });
    const { result } = renderHook(() => useReceivedRequestedCount(), { wrapper: w });
    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBe(2));
  });
});
