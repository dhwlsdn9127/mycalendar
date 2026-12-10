import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApprove } from "../../test/approve";
import { renderWithProviders } from "../../test/renderWithProviders";
import { mockLoggedInServer } from "../../test/session";
import { mockShareServer, received } from "../../test/shareRequests";
import { resetViewport, setViewport } from "../../test/viewport";
import { ApproveDialog } from "./ApproveDialog";

afterEach(resetViewport);

describe("ApproveDialog 모바일 하단 시트 (FE-12, SC-10 모바일)", () => {
  it.each([360, 1440])("%ipx: 시트 모양 dialog로 뜨고 Esc로 닫히며 승인 동작은 같다", async (w) => {
    setViewport(w);
    mockLoggedInServer();
    const req = received("REQUESTED");
    const share = mockShareServer({ received: [req] });
    const approve = mockApprove(share);
    const onClose = vi.fn();
    const onDone = vi.fn();
    renderWithProviders(<ApproveDialog request={req} onClose={onClose} onDone={onDone} />);
    const dlg = screen.getByRole("dialog");
    expect(dlg.className).toMatch(/sheet/);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox", { name: /업무/ }));
    await user.click(screen.getByRole("button", { name: "승인" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(approve.bodies).toEqual([{ categoryIds: [7] }]);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
