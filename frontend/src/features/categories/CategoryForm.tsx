import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { TextField } from "../../components/TextField";
import { categoryNameMessage, errorMessage } from "../../lib/errorMessages";
import { CATEGORY_NAME_MAX, checkCategoryName, length } from "../../lib/validation";
import styles from "./CategoryForm.module.css";
import { useCreateCategory } from "./useCategories";
import { t } from "../../i18n";

/** SCR-07 ①② 새 카테고리 추가. 성공하면 입력을 비운다. */
export function CategoryForm() {
  const create = useCreateCategory();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    const code = checkCategoryName(name);
    if (code) return setError(categoryNameMessage(code));
    setError("");
    try {
      await create.mutateAsync(name);
      setName("");
    } catch (err) {
      const field = err instanceof ApiError ? err.fields?.name : undefined;
      setError(field ? categoryNameMessage(field) : errorMessage(err));
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.input}>
        <TextField
          label={t("새 카테고리")}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          hint={`${length(name)}/${CATEGORY_NAME_MAX}`}
          error={error || undefined}
          autoComplete="off"
        />
      </div>
      <Button type="submit" busy={create.isPending} className={styles.submit}>
        {t("추가")}
      </Button>
    </form>
  );
}
