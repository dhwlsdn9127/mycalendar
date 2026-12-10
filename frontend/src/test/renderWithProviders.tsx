import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { AuthProvider } from "../features/auth/AuthProvider";
import { routes } from "../router";

export const makeQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

export function LocationDisplay() {
  return <div data-testid="location">{useLocation().pathname}</div>;
}

/** 컴포넌트 단위 렌더: QueryClient + MemoryRouter (+ AuthProvider). */
export function renderWithProviders(
  ui: ReactElement,
  { route = "/", withAuth = true }: { route?: string; withAuth?: boolean } = {},
) {
  const inner = (
    <>
      {ui}
      <LocationDisplay />
    </>
  );
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        {withAuth ? <AuthProvider>{inner}</AuthProvider> : inner}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** 실제 라우트 정의로 앱 전체를 렌더(가드·리다이렉트 검증용). */
export function renderApp(route = "/") {
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const utils = render(
    <QueryClientProvider client={makeQueryClient()}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...utils, router };
}
