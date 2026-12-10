import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { ErrorFallback } from "./ErrorFallback";

function Boom(): never {
  throw new Error("boom");
}

it("렌더링 예외가 나면 오류 화면을 보여 준다", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const router = createMemoryRouter([
    { errorElement: <ErrorFallback />, children: [{ path: "/", element: <Boom /> }] },
  ]);
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("alert")).toHaveTextContent("문제가 발생했습니다");
  expect(screen.getByRole("button", { name: "새로고침" })).toBeInTheDocument();
});
