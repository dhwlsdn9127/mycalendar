import { ErrorBanner } from "../../components/ErrorBanner";
import { Skeleton } from "../../components/Skeleton";
import { errorMessage } from "../../lib/errorMessages";
import { CategoryRow } from "./CategoryRow";
import styles from "./CategoryList.module.css";
import { useCategories } from "./useCategories";
import { t } from "../../i18n";

export function CategoryList() {
  const { data, error, isPending, refetch } = useCategories();
  if (isPending && !error) return <Skeleton rows={4} />;
  if (!data) return <ErrorBanner message={errorMessage(error)} onRetry={() => void refetch()} />;
  return (
    <section aria-labelledby="category-list-title">
      <h2 id="category-list-title" className={styles.title}>
        {t("내 카테고리 ({n})", { n: data.length })}
      </h2>
      <ul className={styles.list}>
        {data.map((c, i) => (
          <CategoryRow key={c.categoryId} category={c} index={i} />
        ))}
      </ul>
    </section>
  );
}
