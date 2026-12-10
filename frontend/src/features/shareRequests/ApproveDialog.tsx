import { useState } from "react";
import { ApiError } from "../../api/client";
import type { ShareRequest } from "../../api/types";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { t } from "../../i18n";
import { errorMessage } from "../../lib/errorMessages";
import { CategoryBadge } from "../categories/CategoryBadge";
import { useCategories } from "../categories/useCategories";
import { useApproveShareRequest } from "./useShareRequests";
import styles from "./ApproveDialog.module.css";

export const CANCELED_NOTICE = "취소된 요청입니다. 승인할 수 없습니다";

interface Props {
  request: ShareRequest;
  onClose: () => void;
  /** 승인 성공(인자 없음) 또는 이미 종료된 요청(안내 문구)일 때 호출한다. 호출 측이 닫는다. */
  onDone?: (notice?: string) => void;
}

/** SCR-10. 내 카테고리를 1개 이상 골라 승인한다(PQ-05). 처음엔 모두 미선택(Q-14). */
export function ApproveDialog({ request, onClose, onDone }: Props) {
  const categories = useCategories();
  const approve = useApproveShareRequest();
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState<unknown>(null);

  const toggle = (id: number) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const submit = async () => {
    setError(null);
    try {
      await approve.mutateAsync({ id: request.shareRequestId, categoryIds: selected });
      onDone?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === "SHARE_INVALID_STATE") onDone?.(CANCELED_NOTICE);
      else setError(err);
    }
  };

  return (
    <Modal title={t("공유 승인")} onClose={onClose} variant="sheet">
      <p className={styles.label}>{t("요청자")}</p>
      <p className={styles.value}>
        {request.requester.name} ({request.requester.loginId})
      </p>
      <p className={styles.label}>{t("요청 이유")}</p>
      <p className={styles.value}>{request.message}</p>
      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{t("공유할 카테고리 (1개 이상)")}</legend>
        {categories.isLoading ? (
          <p className={styles.hint}>{t("불러오는 중…")}</p>
        ) : categories.isError ? (
          <ErrorBanner
            message={errorMessage(categories.error)}
            onRetry={() => void categories.refetch()}
          />
        ) : (
          (categories.data ?? []).map((c, i) => (
            <label key={c.categoryId} className={styles.item}>
              <input
                type="checkbox"
                checked={selected.includes(c.categoryId)}
                onChange={() => toggle(c.categoryId)}
              />
              <CategoryBadge name={c.name} index={i} />
              {c.name}
            </label>
          ))
        )}
      </fieldset>
      {selected.length === 0 && (
        <p className={styles.hint}>{t("공유할 카테고리를 1개 이상 선택하세요.")}</p>
      )}
      <p className={styles.hint}>
        {t("승인 이후 새로 만든 카테고리는 자동으로 공유되지 않습니다.")}
      </p>
      {error != null && <ErrorBanner message={errorMessage(error)} />}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onClose}>
          {t("취소")}
        </Button>
        <Button
          busy={approve.isPending}
          disabled={selected.length === 0}
          onClick={() => void submit()}
        >
          {t("승인")}
        </Button>
      </div>
    </Modal>
  );
}
