import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { ErrorFallback } from "./components/ErrorFallback";
import { Layout } from "./components/Layout";
import { GuestOnly, HOME_PATH, RequireAuth } from "./features/auth/RouteGuards";
import { AccountPage } from "./pages/AccountPage";
import { CalendarPage } from "./pages/CalendarPage";
import { CategoryPage } from "./pages/CategoryPage";
import { LoginPage } from "./pages/LoginPage";
import { ScheduleListPage } from "./pages/ScheduleListPage";
import { ShareRequestsPage } from "./pages/ShareRequestsPage";
import { SignupPage } from "./pages/SignupPage";

// 테스트에서 createMemoryRouter(routes)로 재사용한다.
export const routes: RouteObject[] = [
  {
    element: <GuestOnly />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/signup", element: <SignupPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { path: "/calendar", element: <CalendarPage /> },
          { path: "/schedules", element: <ScheduleListPage /> },
          { path: "/categories", element: <CategoryPage /> },
          { path: "/share-requests", element: <ShareRequestsPage /> },
          { path: "/account", element: <AccountPage /> },
        ],
      },
    ],
  },
  { path: "*", element: <Navigate to={HOME_PATH} replace /> },
];

export const createAppRouter = () =>
  createBrowserRouter([{ errorElement: <ErrorFallback />, children: routes }]);
