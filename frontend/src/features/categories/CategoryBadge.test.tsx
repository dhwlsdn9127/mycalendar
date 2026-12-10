import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CATEGORY_PALETTE } from "../../lib/display";
import { CategoryBadge } from "./CategoryBadge";

describe("CategoryBadge", () => {
  it("name 첫 글자와 index 색(팔레트)을 쓰고 보조기기에는 숨긴다", () => {
    render(<CategoryBadge name="work" index={2} />);
    const el = screen.getByText("W");
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el.style.background).not.toBe("");
    expect(CATEGORY_PALETTE[2]).toBeTruthy();
  });
  it("color를 직접 주면 그 색을 쓴다", () => {
    render(<CategoryBadge name="업무" color="#0b7285" textColor="#fff" />);
    expect(screen.getByText("업").style.background).toBe("rgb(11, 114, 133)");
  });
  it("같은 글자라도 index가 다르면 색이 다르다", () => {
    render(
      <>
        <CategoryBadge name="업무" index={1} />
        <CategoryBadge name="업무보고" index={2} />
      </>,
    );
    const [a, b] = screen.getAllByText("업");
    expect(a.style.background).not.toBe(b.style.background);
  });
});
