import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { t } from "../i18n";
import { useAuth } from "../features/auth/useAuth";
import { useReceivedRequestedCount } from "../features/shareRequests/useShareRequests";
import { LanguageSelect } from "./LanguageSelect";
import styles from "./Layout.module.css";

// 한 개의 nav를 CSS로 배치한다: >=768px 헤더 가로 메뉴, <768px 하단 내비 4칸(DOM 중복 없음).
const NAV_ITEMS = [
  { to: "/calendar", label: "캘린더" },
  { to: "/schedules", label: "일정 목록" },
  { to: "/share-requests", label: "공유 요청" },
  { to: "/categories", label: "카테고리" },
];

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  return (
    <div className={styles.userMenu} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.userButton}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("{name} 사용자 메뉴", { name: user?.name ?? "" })}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.userName}>{user?.name}</span>
        <span aria-hidden="true">{open ? " ▴" : " ▾"}</span>
      </button>
      {open && (
        <div id={menuId} role="menu" className={styles.menu}>
          <Link
            to="/account"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => setOpen(false)}
          >
            {t("계정 설정")}
          </Link>
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={() => void logout()}
          >
            {t("로그아웃")}
          </button>
        </div>
      )}
    </div>
  );
}

export function Layout() {
  const requestedCount = useReceivedRequestedCount();
  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <Link to="/calendar" className={styles.brand}>
          MyCalendar
        </Link>
        <nav className={styles.nav} aria-label={t("주 메뉴")}>
          {NAV_ITEMS.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                isActive ? `${styles.navLink} ${styles.active}` : styles.navLink
              }
            >
              {t(label)}
              {to === "/share-requests" && requestedCount > 0 && (
                <>
                  {" "}
                  <span
                    className={styles.badge}
                    role="img"
                    aria-label={t("공유 요청 {n}건", { n: requestedCount })}
                  >
                    {requestedCount > 99 ? "99+" : requestedCount}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <LanguageSelect className={styles.lang} />
        <UserMenu />
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
