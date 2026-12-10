import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockAccountServer } from "../test/account";
import { USER } from "../test/fixtures";
import { renderApp } from "../test/renderWithProviders";

describe("사용자 메뉴 계정 설정 (FE-15)", () => {
  it("메뉴에 `계정 설정` 링크(/account)가 있고 누르면 이동·메뉴가 닫힌다", async () => {
    mockAccountServer();
    const user = userEvent.setup();
    const { router } = renderApp("/share-requests");
    await user.click(await screen.findByRole("button", { name: `${USER.name} 사용자 메뉴` }));

    const link = screen.getByRole("menuitem", { name: "계정 설정" });
    expect(link).toHaveAttribute("href", "/account");
    expect(screen.getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();

    await user.click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe("/account"));
    expect(await screen.findByRole("heading", { name: "계정 설정" })).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
