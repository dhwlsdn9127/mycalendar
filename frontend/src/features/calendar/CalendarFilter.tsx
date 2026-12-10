import { Link } from "react-router";
import type { Category } from "../../api/types";
import { t, useLang } from "../../i18n";
import { categoryColor, categoryInitial, providerColor } from "../../lib/display";
import type { HiddenSets } from "./occurrenceFilter";
import styles from "./CalendarFilter.module.css";

interface Props {
  categories: readonly Category[];
  /** 승인된 제공자. 배열 순번이 제공자 색 순번이다(BR-17). */
  providers: readonly { id: number; name: string }[];
  hidden: HiddenSets;
  onToggleCategory: (categoryId: number) => void;
  onToggleProvider: (providerId: number) => void;
}

/** SCR-03 사이드바 필터(FR-22). 체크 상태는 부모가 들고 있고 거르기는 클라이언트에서 한다. */
export function CalendarFilter({
  categories,
  providers,
  hidden,
  onToggleCategory,
  onToggleProvider,
}: Props) {
  useLang();
  return (
    <aside className={styles.root} aria-label={t("캘린더 필터")}>
      <fieldset className={styles.group}>
        <legend className={styles.legend}>{t("내 카테고리")}</legend>
        {categories.map((c, i) => (
          <label key={c.categoryId} className={styles.item}>
            <input
              type="checkbox"
              style={{ accentColor: categoryColor(i) }}
              checked={!hidden.categoryIds.has(c.categoryId)}
              onChange={() => onToggleCategory(c.categoryId)}
            />
            <span className={styles.icon} aria-hidden="true">
              [{categoryInitial(c.name)}]
            </span>
            <span className={styles.name}>{c.name}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{t("공유 제공자")}</legend>
        {providers.length === 0 ? (
          <p className={styles.empty}>
            {t("공유받는 일정이 없습니다.")} <Link to="/share-requests">{t("공유 요청하기")}</Link>
          </p>
        ) : (
          providers.map((p, i) => (
            <label key={p.id} className={styles.item}>
              <input
                type="checkbox"
                style={{ accentColor: providerColor(i) }}
                checked={!hidden.providerIds.has(p.id)}
                onChange={() => onToggleProvider(p.id)}
              />
              <span
                className={styles.swatch}
                style={{ background: providerColor(i) }}
                aria-hidden="true"
              />
              <span className={styles.name}>{p.name}</span>
            </label>
          ))
        )}
      </fieldset>
    </aside>
  );
}
