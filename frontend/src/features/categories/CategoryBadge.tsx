import { categoryColor, categoryInitial, categoryTextColor } from "../../lib/display";
import styles from "./CategoryBadge.module.css";

interface Props {
  name: string;
  /** 내 카테고리 목록 순번(0부터). color를 직접 주면 무시한다. */
  index?: number;
  color?: string;
  textColor?: string;
}

/** 첫 글자 아이콘(BR-24). 글자가 있으므로 색을 못 봐도 구분된다. */
export function CategoryBadge({ name, index = 0, color, textColor }: Props) {
  return (
    <span
      className={styles.badge}
      aria-hidden="true"
      style={{
        background: color ?? categoryColor(index),
        color: textColor ?? (color ? undefined : categoryTextColor(index)),
      }}
    >
      {categoryInitial(name)}
    </span>
  );
}
