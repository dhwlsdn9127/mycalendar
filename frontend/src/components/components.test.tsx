import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { USER } from "../test/fixtures";
import { renderWithProviders } from "../test/renderWithProviders";
import { mockLoggedInServer } from "../test/session";
import { ErrorBanner } from "./ErrorBanner";
import { Layout } from "./Layout";
import { Modal } from "./Modal";
import { Skeleton } from "./Skeleton";

function renderLayout(route = "/calendar") {
  const state = mockLoggedInServer();
  renderWithProviders(
    <Routes>
      <Route element={<Layout />}>
        <Route path="/calendar" element={<p>캘린더 본문</p>} />
        <Route path="/schedules" element={<p>목록 본문</p>} />
        <Route path="/account" element={<p>계정 본문</p>} />
      </Route>
      <Route path="/login" element={<p>로그인 화면</p>} />
    </Routes>,
    { route },
  );
  return state;
}

describe("Layout", () => {
  it("내비 4개(캘린더·목록·공유·카테고리)와 본문이 DOM에 있다(모바일 하단/데스크톱 헤더 전환은 CSS)", async () => {
    renderLayout();
    const nav = await screen.findByRole("navigation", { name: "주 메뉴" });
    const links = [...nav.querySelectorAll("a")];
    expect(links).toHaveLength(4);
    expect(links.map((a) => a.textContent)).toEqual([
      expect.stringMatching(/캘린더/),
      expect.stringMatching(/목록/),
      expect.stringMatching(/공유/),
      expect.stringMatching(/카테고리/),
    ]);
    expect(screen.getByRole("main")).toHaveTextContent("캘린더 본문");
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });

  it("현재 위치 링크가 aria-current로 표시된다", async () => {
    renderLayout("/schedules");
    const nav = await screen.findByRole("navigation", { name: "주 메뉴" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent(/목록/);
  });

  it("사용자 메뉴: 이름 버튼으로 열고 Esc로 닫으며 포커스가 버튼으로 돌아온다", async () => {
    renderLayout();
    const user = userEvent.setup();
    const btn = await screen.findByRole("button", { name: `${USER.name} 사용자 메뉴` });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "로그아웃" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it("사용자 메뉴 바깥을 누르면 닫힌다", async () => {
    renderLayout();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: `${USER.name} 사용자 메뉴` }));
    await user.click(screen.getByRole("main"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("로그아웃을 누르면 로그아웃 API를 부르고 로그인 화면으로 간다", async () => {
    const s = renderLayout();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: `${USER.name} 사용자 메뉴` }));
    await user.click(screen.getByRole("menuitem", { name: "로그아웃" }));
    // Layout 단독 렌더에는 가드가 없으므로 호출 여부만 본다. 이동은 auth.test(실제 라우터)에서 검증.
    await waitFor(() => expect(s.logout).toBe(1));
  });

  it("계정 설정 메뉴로 이동하고 메뉴가 닫힌다", async () => {
    renderLayout();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: `${USER.name} 사용자 메뉴` }));
    await user.click(screen.getByRole("menuitem", { name: "계정 설정" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/account");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});

function ModalHost({
  withInput = true,
  onClose = () => {},
}: {
  withInput?: boolean;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>열기</button>
      {open && (
        <Modal
          title="일정 추가"
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          {withInput && <input aria-label="제목" />}
          <button>저장</button>
        </Modal>
      )}
    </>
  );
}

describe("Modal", () => {
  it("role=dialog, aria-modal, 제목으로 이름이 붙고 열면 첫 입력에 포커스가 간다", async () => {
    render(<ModalHost />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    const dialog = screen.getByRole("dialog", { name: "일정 추가" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("제목")).toHaveFocus();
  });

  it("입력이 없으면 대화상자 자체에 포커스가 간다", async () => {
    render(<ModalHost withInput={false} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("Esc로 닫히고 포커스가 연 버튼으로 돌아온다", async () => {
    const onClose = vi.fn();
    render(<ModalHost onClose={onClose} />);
    const user = userEvent.setup();
    const opener = screen.getByRole("button", { name: "열기" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("닫기 버튼으로 닫힌다", async () => {
    render(<ModalHost />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    await user.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("오버레이를 누르면 닫히지만 대화상자 안쪽을 누르면 닫히지 않는다", async () => {
    render(<ModalHost />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    await user.click(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByTestId("modal-overlay"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Tab은 대화상자 안에서만 순환한다", async () => {
    render(<ModalHost />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    const dialog = screen.getByRole("dialog");
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("열려 있는 동안 본문 스크롤을 막고 닫으면 되돌린다", async () => {
    render(<ModalHost />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "열기" }));
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).not.toBe("hidden");
  });
});

describe("ErrorBanner", () => {
  it("role=alert로 문구를 알리고 기본 문구는 `불러오지 못했습니다`다", () => {
    render(<ErrorBanner />);
    expect(screen.getByRole("alert")).toHaveTextContent("불러오지 못했습니다");
  });

  it("message를 보이고, onRetry가 있을 때만 `다시 시도` 버튼이 호출된다", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<ErrorBanner message="오류" />);
    expect(screen.getByRole("alert")).toHaveTextContent("오류");
    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
    rerender(<ErrorBanner message="오류" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Skeleton", () => {
  it("aria-busy와 스크린리더용 라벨을 가진다", () => {
    render(<Skeleton />);
    const el = screen.getByRole("status");
    expect(el).toHaveAttribute("aria-busy", "true");
    expect(el).toHaveTextContent("불러오는 중");
  });

  it("rows·label을 반영한다", () => {
    const { container } = render(<Skeleton rows={5} label="세션 확인 중" />);
    expect(screen.getByText("세션 확인 중")).toBeInTheDocument();
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(5);
  });
});
