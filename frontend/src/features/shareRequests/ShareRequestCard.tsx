import { useState } from "react";
import { Button } from "../../components/Button";
import type { ShareBox, ShareRequest, ShareRequestStatus } from "../../api/types";
import { t } from "../../i18n";
import styles from "./ShareRequestCard.module.css";

export type ShareAction = "reject" | "stop" | "unsubscribe" | "cancel";

export const STATUS_LABEL: Record<ShareRequestStatus, string> = {
  REQUESTED: "요청됨",
  APPROVED: "승인",
  REJECTED: "거절",
  CANCELED: "취소",
  STOPPED: "중지",
  UNSUBSCRIBED: "구독 해제",
};

// 서버 시각은 항상 +09:00(KST)이므로 문자열을 그대로 자른다.
const fmt = (iso: string) => iso.slice(0, 16).replace("T", " ");

interface Props {
  request: ShareRequest;
  box: ShareBox;
  /** 받은 '요청됨'의 `승인`. FE-11이 ApproveDialog를 열도록 연결한다. */
  onApprove?: (request: ShareRequest) => void;
  onAction: (action: ShareAction, request: ShareRequest) => void;
}

const isLong = (s: string) => s.length > 120 || s.split("\n").length > 3;

/** SCR-09 요청 카드. 버튼은 상태별 행동 표(FR-12)대로만 보인다. */
export function ShareRequestCard({ request: r, box, onApprove, onAction }: Props) {
  const [open, setOpen] = useState(false);
  const other = box === "received" ? r.requester : r.provider;
  const long = isLong(r.message);

  return (
    <li className={styles.card}>
      <div className={styles.head}>
        <span className={styles.who}>
          {other.name} ({other.loginId})
        </span>
        <span className={`${styles.status} ${styles[r.status] ?? ""}`}>
          {t(STATUS_LABEL[r.status])}
        </span>
        <time className={styles.date} dateTime={r.requestedAt}>
          {fmt(r.requestedAt)}
        </time>
      </div>
      <p className={`${styles.message} ${long && !open ? styles.clamped : ""}`}>{r.message}</p>
      {long && (
        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t("접기") : t("더 보기")}
        </button>
      )}
      {r.status === "APPROVED" && r.sharedCategories.length > 0 && (
        <p className={styles.categories}>
          {t("공유 카테고리: {names}", { names: r.sharedCategories.map((c) => c.name).join(", ") })}
        </p>
      )}
      {box === "received" && r.status === "REQUESTED" && (
        <div className={styles.actions}>
          <Button onClick={() => onApprove?.(r)}>{t("승인")}</Button>
          <Button variant="secondary" onClick={() => onAction("reject", r)}>
            {t("거절")}
          </Button>
        </div>
      )}
      {box === "received" && r.status === "APPROVED" && (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => onAction("stop", r)}>
            {t("공유 중지")}
          </Button>
        </div>
      )}
      {box === "sent" && r.status === "REQUESTED" && (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => onAction("cancel", r)}>
            {t("요청 취소")}
          </Button>
        </div>
      )}
      {box === "sent" && r.status === "APPROVED" && (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => onAction("unsubscribe", r)}>
            {t("구독 해제")}
          </Button>
        </div>
      )}
    </li>
  );
}
