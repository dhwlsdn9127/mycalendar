import { useId, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { ErrorBanner } from "../../components/ErrorBanner";
import { TextField } from "../../components/TextField";
import { t } from "../../i18n";
import { errorMessage, fieldErrorMessage } from "../../lib/errorMessages";
import { SHARE_MESSAGE_MAX, length } from "../../lib/validation";
import styles from "./ShareRequestForm.module.css";
import { useCreateShareRequest } from "./useShareRequests";

interface Props {
  onClose: () => void;
  onSent: () => void;
}

/** SCR-08 본문(모달 안). 서버 오류가 나도 입력값은 유지한다. */
export function ShareRequestForm({ onClose, onSent }: Props) {
  const create = useCreateShareRequest();
  const [loginId, setLoginId] = useState("");
  const [message, setMessage] = useState("");
  const [idError, setIdError] = useState("");
  const [msgError, setMsgError] = useState("");
  const [formError, setFormError] = useState<unknown>(null);
  const msgId = useId();

  const count = length(message.trim());
  const over = count > SHARE_MESSAGE_MAX;
  const disabled = !loginId.trim() || count === 0 || over;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    setIdError("");
    setMsgError("");
    setFormError(null);
    if (!loginId.trim()) return setIdError(fieldErrorMessage("loginId", "REQUIRED"));
    if (count === 0) return setMsgError(fieldErrorMessage("message", "REQUIRED"));
    if (over) return setMsgError(fieldErrorMessage("message", "TOO_LONG"));
    try {
      await create.mutateAsync({ providerLoginId: loginId.trim(), message: message.trim() });
      onSent();
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : undefined;
      if (fields?.providerLoginId || fields?.message) {
        if (fields.providerLoginId)
          setIdError(fieldErrorMessage("loginId", fields.providerLoginId));
        if (fields.message) setMsgError(fieldErrorMessage("message", fields.message));
      } else if (err instanceof ApiError && err.code === "TARGET_USER_NOT_FOUND") {
        setIdError(errorMessage(err));
      } else {
        setFormError(err);
      }
    }
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <p className={styles.intro}>{t("상대의 일정을 공유받으려면 상대가 승인해야 합니다.")}</p>
      <TextField
        label={t("상대 로그인ID *")}
        value={loginId}
        onChange={(e) => {
          setLoginId(e.target.value);
          setIdError("");
        }}
        error={idError || undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      <div className={styles.field}>
        <label htmlFor={msgId} className={styles.label}>
          {t("요청 이유 *")}
        </label>
        <textarea
          id={msgId}
          className={`${styles.textarea} ${msgError ? styles.invalid : ""}`}
          rows={4}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setMsgError("");
          }}
          aria-invalid={msgError ? true : undefined}
          aria-describedby={`${msgId}-count`}
        />
        <p id={`${msgId}-count`} className={`${styles.counter} ${over ? styles.over : ""}`}>
          {count}/{SHARE_MESSAGE_MAX}
        </p>
        {msgError && (
          <p role="alert" className={styles.error}>
            <span aria-hidden="true">! </span>
            {msgError}
          </p>
        )}
      </div>
      {formError != null && <ErrorBanner message={errorMessage(formError)} />}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={onClose}>
          {t("취소")}
        </Button>
        <Button type="submit" busy={create.isPending} disabled={disabled}>
          {t("요청 보내기")}
        </Button>
      </div>
    </form>
  );
}
