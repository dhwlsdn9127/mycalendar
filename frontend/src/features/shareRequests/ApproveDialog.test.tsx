import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { mockApprove } from "../../test/approve";
import { renderWithProviders } from "../../test/renderWithProviders";
import { mockLoggedInServer } from "../../test/session";
import { mockShareServer, received } from "../../test/shareRequests";
import { ApproveDialog } from "./ApproveDialog";

function setup(
  over: Parameters<typeof received>[1] = {},
  opts: Parameters<typeof mockApprove>[1] = {},
) {
  mockLoggedInServer();
  const req = received("REQUESTED", over);
  const share = mockShareServer({ received: [req] });
  const approve = mockApprove(share, opts);
  const onClose = vi.fn();
  const onDone = vi.fn();
  renderWithProviders(<ApproveDialog request={req} onClose={onClose} onDone={onDone} />);
  return { req, share, approve, onClose, onDone, user: userEvent.setup() };
}
const box = (name: RegExp) => screen.findByRole("checkbox", { name });
const submit = () => screen.getByRole("button", { name: "승인" });

describe("ApproveDialog (SCR-10, SC-10)", () => {
  it("요청자·메시지(줄바꿈 유지)와 BR-15 안내가 보인다", async () => {
    setup({ message: "첫줄\n둘째줄" });
    await box(/업무/);
    const dlg = screen.getByRole("dialog");
    expect(dlg).toHaveTextContent("지영 (jiyoung)");
    expect((within(dlg).getByText(/첫줄/) as HTMLElement).textContent).toBe("첫줄\n둘째줄");
    expect(dlg).toHaveTextContent("승인 이후 새로 만든 카테고리는 자동으로 공유되지 않습니다");
  });

  it("<script> 메시지는 텍스트로만 렌더된다", async () => {
    const evil = "<script>window.__x=1</script>";
    setup({ message: evil });
    await box(/업무/);
    expect(screen.getByText(evil)).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });

  it("처음엔 모두 미선택·승인 비활성, 1개 이상이면 활성, 모두 해제하면 다시 비활성(PQ-05)", async () => {
    const { user, approve } = setup();
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    boxes.forEach((b) => expect(b).not.toBeChecked());
    expect(submit()).toBeDisabled();
    await user.click(boxes[1]!);
    expect(submit()).toBeEnabled();
    await user.click(boxes[1]!);
    expect(submit()).toBeDisabled();
    expect(approve.bodies).toEqual([]);
  });

  it("여러 개 선택하면 선택한 id들이 본문에 실리고 성공 시 onDone·닫힘", async () => {
    const { user, approve, req, onClose, onDone, share } = setup();
    await user.click(await box(/기본/));
    await user.click(await box(/가족/));
    await user.click(submit());
    await waitFor(() => expect(approve.bodies).toEqual([{ categoryIds: [1, 8] }]));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith());
    expect(onClose).not.toHaveBeenCalled();
    expect(share.received[0]).toMatchObject({
      shareRequestId: req.shareRequestId,
      status: "APPROVED",
    });
  });

  it("취소 버튼·Esc는 API를 부르지 않고 닫는다", async () => {
    const { user, approve, onClose } = setup();
    await box(/업무/);
    await user.click(screen.getByRole("button", { name: "취소" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(approve.bodies).toEqual([]);
  });

  it("취소된 요청(SHARE_INVALID_STATE)이면 안내 문구와 함께 onDone을 부른다", async () => {
    const { user, onDone } = setup({}, { error: { status: 409, code: "SHARE_INVALID_STATE" } });
    await user.click(await box(/업무/));
    await user.click(submit());
    await waitFor(() =>
      expect(onDone).toHaveBeenCalledWith("취소된 요청입니다. 승인할 수 없습니다"),
    );
  });

  it("그 밖의 오류는 대화상자 안 alert로 보이고 선택이 유지된다", async () => {
    const { user, onClose, onDone } = setup({}, { error: { status: 500, code: "INTERNAL_ERROR" } });
    const work = await box(/업무/);
    await user.click(work);
    await user.click(submit());
    const dlg = screen.getByRole("dialog");
    expect(await within(dlg).findByRole("alert")).toBeInTheDocument();
    expect(work).toBeChecked();
    expect(submit()).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("카테고리 조회 실패 시 오류를 보이고 승인할 수 없다", async () => {
    setup({}, { categoryError: true });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(submit()).toBeDisabled();
  });

  it("전송 중 승인을 다시 눌러도 요청은 한 번만 간다", async () => {
    const { user, approve } = setup({}, { delayMs: 100 });
    await user.click(await box(/업무/));
    await user.dblClick(submit());
    await waitFor(() => expect(approve.bodies).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 200));
    expect(approve.bodies).toHaveLength(1);
  });
});
