import { LOAD_FAILED_MESSAGE } from "../lib/errorMessages";
import { t } from "../i18n";
import { Button } from "./Button";
import styles from "./ErrorBanner.module.css";

interface Props {
  message?: string;
  onRetry?: () => void;
}

/** 영역 상단 오류 배너. `role="alert"`로 알린다. */
export function ErrorBanner({ message = LOAD_FAILED_MESSAGE, onRetry }: Props) {
  return (
    <div className={styles.root} role="alert">
      <span aria-hidden="true">! </span>
      <span className={styles.message}>{t(message)}</span>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t("다시 시도")}
        </Button>
      )}
    </div>
  );
}
