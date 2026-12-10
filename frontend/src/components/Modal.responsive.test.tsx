import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetViewport, setViewport } from "../test/viewport";
import { Modal } from "./Modal";

afterEach(resetViewport);

describe("Modal variant (FE-12: 폼·상세 모바일 전체 화면, 승인·필터 하단 시트)", () => {
  it("기본은 시트·패널 클래스가 없다(모바일 전체 화면은 CSS 기본)", () => {
    render(
      <Modal title="상세" onClose={() => {}}>
        본문
      </Modal>,
    );
    expect(screen.getByRole("dialog").className).not.toMatch(/sheet|panel/);
  });

  it.each(["sheet", "panel"] as const)("%s는 해당 클래스가 붙는다", (variant) => {
    render(
      <Modal title="x" variant={variant} onClose={() => {}}>
        본문
      </Modal>,
    );
    expect(screen.getByRole("dialog").className).toMatch(variant);
  });

  it("360px에서도 role=dialog, aria-modal, 제목 연결, Esc로 닫힌다", async () => {
    setViewport(360);
    const onClose = vi.fn();
    render(
      <Modal title="공유 승인" variant="sheet" onClose={onClose}>
        본문
      </Modal>,
    );
    const dlg = screen.getByRole("dialog", { name: "공유 승인" });
    expect(dlg).toHaveAttribute("aria-modal", "true");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
