import { t } from "../i18n";
import styles from "./Skeleton.module.css";

interface Props {
  rows?: number;
  label?: string;
}

/** 영역 단위 로딩 표시. 틀은 유지하고 내용만 대체한다(와이어프레임 4.2). */
export function Skeleton({ rows = 3, label = "불러오는 중" }: Props) {
  return (
    <div className={styles.root} aria-busy="true" role="status">
      <span className={styles.srOnly}>{t(label)}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.row} aria-hidden="true" />
      ))}
    </div>
  );
}
