import { Button } from "../../components/Button";
import { Modal } from "../../components/Modal";
import { t } from "../../i18n";
import { errorMessage } from "../../lib/errorMessages";
import styles from "./Account.module.css";
import { useWithdraw } from "./useWithdraw";

/** SCR-11 확인 대화상자. 취소는 API를 부르지 않고, 실패는 안에서 보인다. */
export function WithdrawDialog({ onClose }: { onClose: () => void }) {
  const withdraw = useWithdraw();
  return (
    <Modal title={t("회원 탈퇴")} onClose={() => !withdraw.isPending && onClose()}>
      <div className={styles.dialogBody}>
        <p className={styles.confirmText}>{t("정말 탈퇴할까요? 모든 데이터가 삭제됩니다.")}</p>
        {withdraw.isError && (
          <p className={styles.error} role="alert">
            {errorMessage(withdraw.error)}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose} disabled={withdraw.isPending}>
            {t("취소")}
          </Button>
          <Button variant="danger" busy={withdraw.isPending} onClick={() => withdraw.mutate()}>
            {t("탈퇴")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
