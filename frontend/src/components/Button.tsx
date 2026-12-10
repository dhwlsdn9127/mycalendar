import type { ButtonHTMLAttributes } from "react";
import styles from "./Button.module.css";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger";
  block?: boolean;
  /** 처리 중: 버튼을 비활성화하고 스피너를 보인다. */
  busy?: boolean;
}

export function Button({
  variant = "primary",
  block,
  busy,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: Props) {
  const cls = [styles.button, styles[variant], block && styles.block, className]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} type={type} className={cls} disabled={disabled || busy}>
      {busy && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}
