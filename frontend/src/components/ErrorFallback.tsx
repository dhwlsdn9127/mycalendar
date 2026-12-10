import { t } from "../i18n";
import { Button } from "./Button";
import styles from "./ErrorBanner.module.css";

/** 렌더링 중 예외가 나면 빈 화면 대신 보여 주는 최상위 오류 화면(라우터 errorElement). */
export function ErrorFallback() {
  return (
    <div className={styles.root} role="alert">
      <span className={styles.message}>{t("문제가 발생했습니다. 새로고침해 주세요.")}</span>
      <Button variant="secondary" onClick={() => window.location.reload()}>
        {t("새로고침")}
      </Button>
    </div>
  );
}
