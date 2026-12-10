import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { TextField } from "../components/TextField";
import { LanguageSelect } from "../components/LanguageSelect";
import { useAuth } from "../features/auth/useAuth";
import { t } from "../i18n";
import { errorMessage, SESSION_EXPIRED_MESSAGE } from "../lib/errorMessages";
import styles from "./AuthPage.module.css";

/** SCR-01. 성공하면 GuestOnly 가드가 SCR-03으로 보낸다. */
export function LoginPage() {
  const { login, sessionExpired } = useAuth();
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || !loginId || !password) return;
    setBusy(true);
    setError(null);
    try {
      await login({ loginId: loginId.trim(), password });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  // 서버·네트워크 오류만 `다시 시도`를 보인다. 자격 증명·429는 입력을 고쳐 다시 제출한다.
  const retryable = error instanceof ApiError && (error.status === 0 || error.status >= 500);

  return (
    <div className={styles.wrap}>
      <LanguageSelect className={styles.lang} />
      <main className={styles.card}>
        <h1 className={styles.title}>MyCalendar</h1>
        {sessionExpired && (
          <p className={styles.notice} role="status">
            {t(SESSION_EXPIRED_MESSAGE)}
          </p>
        )}
        <form className={styles.form} onSubmit={submit} noValidate>
          <TextField
            label={t("로그인ID")}
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
          />
          <TextField
            label={t("비밀번호")}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          {error != null && (
            <ErrorBanner
              message={errorMessage(error)}
              onRetry={retryable ? () => void submit() : undefined}
            />
          )}
          <Button type="submit" block busy={busy} disabled={!loginId || !password}>
            {t("로그인")}
          </Button>
        </form>
        <p className={styles.switch}>
          {t("계정이 없으신가요?")} <Link to="/signup">{t("회원가입")}</Link>
        </p>
      </main>
    </div>
  );
}
