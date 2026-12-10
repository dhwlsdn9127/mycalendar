import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Category } from "../../api/types";
import { CalendarFilter } from "./CalendarFilter";
import type { HiddenSets } from "./occurrenceFilter";

const cat = (categoryId: number, name: string): Category => ({
  categoryId,
  name,
  isDefault: false,
  scheduleCount: 0,
});
const CATS = [cat(1, "기본"), cat(7, "업무"), cat(8, "study")];
const PROVIDERS = [
  { id: 2, name: "민수" },
  { id: 3, name: "지영" },
];
const none: HiddenSets = { categoryIds: new Set(), providerIds: new Set() };

function setup(over: Partial<Parameters<typeof CalendarFilter>[0]> = {}) {
  const onToggleCategory = vi.fn();
  const onToggleProvider = vi.fn();
  render(
    <MemoryRouter>
      <CalendarFilter
        categories={CATS}
        providers={PROVIDERS}
        hidden={none}
        onToggleCategory={onToggleCategory}
        onToggleProvider={onToggleProvider}
        {...over}
      />
    </MemoryRouter>,
  );
  return { onToggleCategory, onToggleProvider, user: userEvent.setup() };
}

describe("CalendarFilter (SCR-03, FE-08)", () => {
  it("처음에는 모든 카테고리·제공자가 선택돼 있고 아이콘·이름이 보인다", () => {
    setup();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
    for (const cb of screen.getAllByRole("checkbox")) expect(cb).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "기본" })).toBeInTheDocument();
    // 첫 글자 아이콘(영문은 대문자)
    expect(screen.getByText("[기]")).toBeInTheDocument();
    expect(screen.getByText("[S]")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /민수/ })).toBeInTheDocument();
    expect(screen.getByText("내 카테고리")).toBeInTheDocument();
    expect(screen.getByText("공유 제공자")).toBeInTheDocument();
  });

  it("해제된 id는 체크가 풀려 보인다", () => {
    setup({ hidden: { categoryIds: new Set([7]), providerIds: new Set([3]) } });
    expect(screen.getByRole("checkbox", { name: /업무/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /지영/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /기본/ })).toBeChecked();
  });

  it("카테고리·제공자 체크 변경은 각 콜백에 id를 넘긴다", async () => {
    const { user, onToggleCategory, onToggleProvider } = setup();
    await user.click(screen.getByRole("checkbox", { name: /업무/ }));
    expect(onToggleCategory).toHaveBeenCalledWith(7);
    expect(onToggleProvider).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: /지영/ }));
    expect(onToggleProvider).toHaveBeenCalledWith(3);
  });

  it("공유 제공자가 없으면 안내와 [공유 요청하기] 링크를 보인다", () => {
    setup({ providers: [] });
    const group = screen.getByText("공유 제공자").closest("fieldset")!;
    expect(group).toHaveTextContent("공유받는 일정이 없습니다.");
    expect(within(group).getByRole("link", { name: "공유 요청하기" })).toHaveAttribute(
      "href",
      "/share-requests",
    );
    expect(within(group).queryByRole("checkbox")).toBeNull();
  });
});
