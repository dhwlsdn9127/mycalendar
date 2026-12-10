import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { API_BASE } from "./fixtures";
import { server } from "./server";

// 구현 쪽 vitest env가 없을 때를 대비해 기본값을 둔다(모듈 import 전에 실행됨).
if (!import.meta.env.VITE_API_BASE_URL) vi.stubEnv("VITE_API_BASE_URL", API_BASE);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  if (!import.meta.env.VITE_API_BASE_URL) vi.stubEnv("VITE_API_BASE_URL", API_BASE);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});
afterAll(() => server.close());
