import { Navigate, Outlet } from "react-router";
import { Skeleton } from "../../components/Skeleton";
import { t } from "../../i18n";
import { useAuth } from "./useAuth";

export const HOME_PATH = "/calendar";
export const LOGIN_PATH = "/login";

/** 미인증이면 SCR-01로 보낸다. 세션 복원 중에는 앱 화면도 로그인 화면도 보이지 않게 한다. */
export function RequireAuth() {
  const { status } = useAuth();
  if (status === "loading") return <Skeleton rows={4} label={t("세션 확인 중")} />;
  if (status === "anonymous") return <Navigate to={LOGIN_PATH} replace />;
  return <Outlet />;
}

/** 로그인·가입 화면: 인증된 상태면 SCR-03으로 보낸다(가입 직후 자동 로그인도 여기서 이동). */
export function GuestOnly() {
  const { status } = useAuth();
  if (status === "loading") return <Skeleton rows={4} label={t("세션 확인 중")} />;
  if (status === "authenticated") return <Navigate to={HOME_PATH} replace />;
  return <Outlet />;
}
