import { useState } from "react";
import { WithdrawDialog } from "../features/account/WithdrawDialog";
import { useAuth } from "../features/auth/useAuth";
import { Button } from "../components/Button";
import { t } from "../i18n";
import styles from "./AccountPage.module.css";

/** SCR-11 계정 설정 (FR-03). */
export function AccountPage() {
  const { user } = useAuth();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t("계정 설정")}</h1>
      <dl className={styles.fields}>
        <dt>{t("로그인ID")}</dt>
        <dd>
          {user?.loginId} <span className={styles.muted}>({t("변경 불가")})</span>
        </dd>
        <dt>{t("이름")}</dt>
        <dd>{user?.name}</dd>
      </dl>
      <section className={styles.danger} aria-labelledby="withdraw-heading">
        <h2 id="withdraw-heading" className={styles.heading}>
          {t("회원 탈퇴")}
        </h2>
        <p className={styles.notice}>
          {t(
            "탈퇴하면 내 일정·카테고리가 모두 삭제되고, 진행 중인 공유(요청됨·승인)가 종료됩니다. 되돌릴 수 없습니다.",
          )}
        </p>
        <Button variant="danger" onClick={() => setConfirming(true)}>
          {t("회원 탈퇴")}
        </Button>
      </section>
      {confirming && <WithdrawDialog onClose={() => setConfirming(false)} />}
    </div>
  );
}
