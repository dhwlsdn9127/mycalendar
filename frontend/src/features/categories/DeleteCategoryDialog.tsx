import { useState } from "react";
import type { Category } from "../../api/types";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { Modal } from "../../components/Modal";
import { errorMessage } from "../../lib/errorMessages";
import { useShareRequests } from "../shareRequests/useShareRequests";
import styles from "./CategoryList.module.css";
import { useDeleteCategory } from "./useCategories";
import { t } from "../../i18n";

/** SCR-07 삭제 확인(Q-09, SC-17 2b). 공유 중 여부는 받은 요청의 '승인' 건 공유 카테고리로 판단한다. */
export function DeleteCategoryDialog({
  category,
  onClose,
}: {
  category: Category;
  onClose: () => void;
}) {
  const del = useDeleteCategory();
  const received = useShareRequests("received");
  const [error, setError] = useState<unknown>(null);
  const shared = (received.data ?? []).some(
    (r) =>
      r.status === "APPROVED" &&
      r.sharedCategories.some((c) => c.categoryId === category.categoryId),
  );

  const confirm = async () => {
    setError(null);
    try {
      await del.mutateAsync(category.categoryId);
      onClose();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Modal title={t("카테고리 삭제")} onClose={onClose}>
      <p className={styles.confirmText}>
        {t("일정 {n}개가 '기본' 카테고리로 이동합니다. 삭제할까요?", { n: category.scheduleCount })}
      </p>
      {shared && (
        <p className={styles.confirmText}>
          {t("공유 중인 카테고리입니다. 삭제하면 상대에게 해당 일정이 보이지 않습니다.")}
        </p>
      )}
      {error != null && <ErrorBanner message={errorMessage(error)} />}
      <div className={styles.confirmActions}>
        <Button variant="secondary" onClick={onClose}>
          {t("취소")}
        </Button>
        <Button variant="danger" busy={del.isPending} onClick={() => void confirm()}>
          {t("삭제")}
        </Button>
      </div>
    </Modal>
  );
}
