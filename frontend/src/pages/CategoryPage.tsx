import { CategoryForm } from "../features/categories/CategoryForm";
import { CategoryList } from "../features/categories/CategoryList";
import { t } from "../i18n";
import styles from "./CategoryPage.module.css";

/** SCR-07. */
export function CategoryPage() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t("카테고리 관리")}</h1>
      <CategoryForm />
      <CategoryList />
    </div>
  );
}
