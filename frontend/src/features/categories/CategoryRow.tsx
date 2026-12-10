import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { Category } from "../../api/types";
import { Button } from "../../components/Button";
import { TextField } from "../../components/TextField";
import { categoryNameMessage, errorMessage } from "../../lib/errorMessages";
import { CATEGORY_NAME_MAX, checkCategoryName, length } from "../../lib/validation";
import { CategoryBadge } from "./CategoryBadge";
import styles from "./CategoryList.module.css";
import { DeleteCategoryDialog } from "./DeleteCategoryDialog";
import { useUpdateCategory } from "./useCategories";
import { t } from "../../i18n";

/** SCR-07 ④ 카테고리 행. 이름 변경은 행 안에서 입력으로 바뀐다(FR-05). '기본'은 삭제 불가(Q-07). */
export function CategoryRow({ category: c, index }: { category: Category; index: number }) {
  const update = useUpdateCategory();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(c.name);
  const [error, setError] = useState("");

  const start = () => {
    setName(c.name);
    setError("");
    setEditing(true);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (update.isPending) return;
    const code = checkCategoryName(name);
    if (code) return setError(categoryNameMessage(code));
    if (name.trim() === c.name) return setEditing(false);
    try {
      await update.mutateAsync({ id: c.categoryId, name });
      setEditing(false);
    } catch (err) {
      const field = err instanceof ApiError ? err.fields?.name : undefined;
      setError(field ? categoryNameMessage(field) : errorMessage(err));
    }
  };

  if (editing)
    return (
      <li className={styles.item}>
        <CategoryBadge name={name.trim() || c.name} index={index} />
        <form className={styles.editForm} onSubmit={save} noValidate>
          <div className={styles.editInput}>
            <TextField
              label={t("{name} 이름", { name: c.name })}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              hint={`${length(name)}/${CATEGORY_NAME_MAX}`}
              error={error || undefined}
              autoComplete="off"
              autoFocus
            />
          </div>
          <Button type="submit" busy={update.isPending}>
            {t("저장")}
          </Button>
          <Button variant="secondary" onClick={() => setEditing(false)}>
            {t("취소")}
          </Button>
        </form>
      </li>
    );

  return (
    <li className={styles.item}>
      <CategoryBadge name={c.name} index={index} />
      <span className={styles.name}>{c.name}</span>
      <span className={styles.count}>{t("일정 {n}개", { n: c.scheduleCount })}</span>
      <span className={styles.actions}>
        <Button
          variant="secondary"
          onClick={start}
          aria-label={t("{name} 이름 변경", { name: c.name })}
        >
          {t("이름 변경")}
        </Button>
        {c.isDefault ? (
          <span className={styles.note}>{t("(삭제 불가)")}</span>
        ) : (
          <Button
            variant="danger"
            onClick={() => setDeleting(true)}
            aria-label={t("{name} 삭제", { name: c.name })}
          >
            {t("삭제")}
          </Button>
        )}
      </span>
      {deleting && <DeleteCategoryDialog category={c} onClose={() => setDeleting(false)} />}
    </li>
  );
}
