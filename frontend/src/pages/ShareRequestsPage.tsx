import { useState, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import type { ShareBox, ShareRequest } from "../api/types";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { Modal } from "../components/Modal";
import { Skeleton } from "../components/Skeleton";
import { ApproveDialog } from "../features/shareRequests/ApproveDialog";
import { ShareRequestCard, type ShareAction } from "../features/shareRequests/ShareRequestCard";
import { ShareRequestForm } from "../features/shareRequests/ShareRequestForm";
import {
  useCancelShareRequest,
  useReceivedRequestedCount,
  useRejectShareRequest,
  useShareRequests,
  useStopSharing,
  useUnsubscribe,
} from "../features/shareRequests/useShareRequests";
import { errorMessage } from "../lib/errorMessages";
import { t } from "../i18n";
import styles from "./ShareRequestsPage.module.css";

const CONFIRM: Record<ShareAction, { title: string; text: string; ok: string }> = {
  reject: { title: "요청 거절", text: "이 공유 요청을 거절할까요?", ok: "거절" },
  cancel: { title: "요청 취소", text: "이 공유 요청을 취소할까요?", ok: "요청 취소" },
  stop: {
    title: "공유 중지",
    text: "공유를 중지할까요? 상대에게 내 일정이 즉시 보이지 않습니다",
    ok: "공유 중지",
  },
  unsubscribe: {
    title: "구독 해제",
    text: "구독을 해제할까요? 해당 제공자의 일정이 목록·캘린더에서 사라집니다",
    ok: "구독 해제",
  },
};

const BOXES: ShareBox[] = ["received", "sent"];
export const INVALID_STATE_NOTICE = "이미 종료된 요청입니다";

function ConfirmDialog({
  pending,
  onClose,
  onDone,
}: {
  pending: { action: ShareAction; request: ShareRequest };
  onClose: () => void;
  onDone: (notice?: string) => void;
}) {
  const reject = useRejectShareRequest();
  const cancel = useCancelShareRequest();
  const stop = useStopSharing();
  const unsub = useUnsubscribe();
  const [error, setError] = useState<unknown>(null);
  const { action, request } = pending;
  const mutation = { reject, cancel, stop, unsubscribe: unsub }[action];
  const c = CONFIRM[action];

  const confirm = async () => {
    setError(null);
    try {
      await mutation.mutateAsync(request.shareRequestId);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === "SHARE_INVALID_STATE")
        onDone(INVALID_STATE_NOTICE);
      else setError(err);
    }
  };

  return (
    <Modal title={t(c.title)} onClose={onClose}>
      <p className={styles.confirmText}>{t(c.text)}</p>
      {error != null && <ErrorBanner message={errorMessage(error)} />}
      <div className={styles.confirmActions}>
        <Button variant="secondary" onClick={onClose}>
          {t("취소")}
        </Button>
        <Button variant="danger" busy={mutation.isPending} onClick={() => void confirm()}>
          {t(c.ok)}
        </Button>
      </div>
    </Modal>
  );
}

/** SCR-09. */
export function ShareRequestsPage() {
  const [params, setParams] = useSearchParams();
  const box: ShareBox = params.get("box") === "sent" ? "sent" : "received";
  const [formOpen, setFormOpen] = useState(params.get("new") === "1");
  const [pending, setPending] = useState<{ action: ShareAction; request: ShareRequest } | null>(
    null,
  );
  const [approving, setApproving] = useState<ShareRequest | null>(null);
  const [notice, setNotice] = useState("");
  const query = useShareRequests(box);
  const requestedCount = useReceivedRequestedCount();

  const select = (b: ShareBox) => {
    setNotice("");
    setParams({ box: b }, { replace: true });
  };
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = BOXES[1 - BOXES.indexOf(box)]!;
    select(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  const items = query.data ?? [];
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <h1 className={styles.title}>{t("공유 요청")}</h1>
        <Button onClick={() => setFormOpen(true)}>{t("+ 새 요청")}</Button>
      </div>
      <div className={styles.toolbar}>
        <div
          className={styles.tabs}
          role="tablist"
          aria-label={t("공유 요청 구분")}
          onKeyDown={onTabKey}
        >
          {BOXES.map((b) => (
            <button
              key={b}
              id={`tab-${b}`}
              type="button"
              role="tab"
              className={styles.tab}
              aria-selected={box === b}
              aria-controls="share-panel"
              tabIndex={box === b ? 0 : -1}
              onClick={() => select(b)}
            >
              {b === "received" ? t("받은 요청 ({n})", { n: requestedCount }) : t("보낸 요청")}
            </button>
          ))}
        </div>
        <Button
          variant="secondary"
          busy={query.isFetching && !query.isLoading}
          onClick={() => void query.refetch()}
        >
          {t("새로고침")}
        </Button>
      </div>
      {notice && (
        <p className={styles.notice} role="status">
          {t(notice)}
        </p>
      )}
      <div id="share-panel" role="tabpanel" aria-labelledby={`tab-${box}`}>
        {query.isLoading ? (
          <Skeleton rows={3} />
        ) : query.isError ? (
          <ErrorBanner message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            {box === "received" ? (
              <p>{t("받은 공유 요청이 없습니다")}</p>
            ) : (
              <>
                <p>{t("보낸 공유 요청이 없습니다.")}</p>
                <Button onClick={() => setFormOpen(true)}>{t("+ 새 요청")}</Button>
              </>
            )}
          </div>
        ) : (
          <ul className={styles.list}>
            {items.map((r) => (
              <ShareRequestCard
                key={r.shareRequestId}
                request={r}
                box={box}
                onApprove={setApproving}
                onAction={(action, request) => setPending({ action, request })}
              />
            ))}
          </ul>
        )}
      </div>
      {formOpen && (
        <Modal title={t("공유 요청 보내기")} onClose={() => setFormOpen(false)}>
          <ShareRequestForm
            onClose={() => setFormOpen(false)}
            onSent={() => {
              setFormOpen(false);
              select("sent");
            }}
          />
        </Modal>
      )}
      {approving && (
        <ApproveDialog
          request={approving}
          onClose={() => setApproving(null)}
          onDone={(n) => {
            setApproving(null);
            if (n) setNotice(n);
          }}
        />
      )}
      {pending && (
        <ConfirmDialog
          pending={pending}
          onClose={() => setPending(null)}
          onDone={(n) => {
            setPending(null);
            if (n) setNotice(n);
          }}
        />
      )}
    </div>
  );
}
