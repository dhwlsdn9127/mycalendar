import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";
import { Button } from "./Button";
import styles from "./Modal.module.css";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** dialog: 모바일 전체 화면. sheet: 모바일 하단 시트(승인). panel: 모바일 하단 시트, 태블릿 슬라이드 패널(필터). */
  variant?: "dialog" | "sheet" | "panel";
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * 기본은 데스크톱·태블릿 가운데 모달, 모바일(<768px) 전체 화면(CSS). variant로 시트·패널 모양을 고른다.
 * 열면 첫 입력(없으면 대화상자)으로 포커스, Esc로 닫기, Tab은 안에서만 돌고, 닫으면 연 요소로 포커스를 돌려준다.
 */
export function Modal({ title, onClose, children, variant = "dialog" }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    (dialog.querySelector<HTMLElement>("input, select, textarea") ?? dialog).focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      opener?.focus();
    };
  }, []);

  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      data-testid="modal-overlay"
    >
      <div
        ref={dialogRef}
        className={`${styles.dialog} ${variant === "dialog" ? "" : styles[variant]}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className={styles.header}>
          <Button variant="secondary" className={styles.close} onClick={onClose}>
            {t("닫기")}
          </Button>
          <h2 id={titleId} className={styles.title}>
            {t(title)}
          </h2>
        </header>
        <div className={styles.body}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
