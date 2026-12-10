import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import type { FieldErrorCode } from "../api/types";
import { Button } from "../components/Button";
import { ErrorBanner } from "../components/ErrorBanner";
import { LanguageSelect } from "../components/LanguageSelect";
import { TextField } from "../components/TextField";
import { useAuth } from "../features/auth/useAuth";
import { t } from "../i18n";
import { errorMessage, fieldErrorMessage } from "../lib/errorMessages";
import { checkLoginId, checkPassword, checkUserName } from "../lib/validation";
import styles from "./AuthPage.module.css";

const FIELDS = ["loginId", "password", "name"] as const;
type Field = (typeof FIELDS)[number];
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;

const CHECKS: Record<Field, (v: string) => FieldErrorCode | null> = {
  loginId: checkLoginId,
  password: checkPassword,
  name: checkUserName,
};

const validate = (field: Field, value: string): string | undefined => {
  const code = CHECKS[field](value);
  return code ? fieldErrorMessage(field, code) : undefined;
};

/** SCR-02. 포커스 이탈·제출 시 검증하고, 성공하면 자동 로그인되어 GuestOnly 가드가 SCR-03으로 보낸다. */
export function SignupPage() {
  const { signup } = useAuth();
  const [values, setValues] = useState<Values>({ loginId: "", password: "", name: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // 첫 오류 필드로 포커스(입력의 name이 필드 이름이다).
  const focusFirst = (form: HTMLFormElement, errs: Errors) => {
    const first = FIELDS.find((f) => errs[f]);
    if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (busy) return;
    const found: Errors = {};
    for (const f of FIELDS) {
      const msg = validate(f, values[f]);
      if (msg) found[f] = msg;
    }
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return focusFirst(form, found);

    setBusy(true);
    try {
      await signup({
        loginId: values.loginId.trim(),
        password: values.password,
        name: values.name.trim(),
      });
    } catch (err) {
      const fromServer: Errors = {};
      if (err instanceof ApiError && err.code === "LOGIN_ID_TAKEN") {
        fromServer.loginId = errorMessage(err);
      } else if (err instanceof ApiError && err.code === "VALIDATION_FAILED" && err.fields) {
        for (const f of FIELDS) {
          const code = err.fields[f];
          if (code) fromServer[f] = fieldErrorMessage(f, code);
        }
      }
      if (Object.keys(fromServer).length > 0) {
        setErrors(fromServer);
        focusFirst(form, fromServer);
      } else {
        setFormError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const bind = (f: Field) => ({
    name: f,
    value: values[f],
    error: errors[f],
    onChange: (e: ChangeEvent<HTMLInputElement>) =>
      setValues((v) => ({ ...v, [f]: e.target.value })),
    onBlur: () => setErrors((errs) => ({ ...errs, [f]: validate(f, values[f]) })),
  });

  return (
    <div className={styles.wrap}>
      <LanguageSelect className={styles.lang} />
      <main className={styles.card}>
        <h1 className={styles.title}>{t("회원가입")}</h1>
        <form className={styles.form} onSubmit={submit} noValidate>
          {formError != null && <ErrorBanner message={errorMessage(formError)} />}
          <TextField
            label={t("로그인ID")}
            hint={t("4~20자, 영문 소문자·숫자·밑줄")}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...bind("loginId")}
          />
          <TextField
            label={t("비밀번호")}
            type="password"
            hint={t("8~64자, 영문과 숫자를 포함")}
            autoComplete="new-password"
            {...bind("password")}
          />
          <TextField label={t("이름")} hint={t("1~30자")} autoComplete="name" {...bind("name")} />
          <Button type="submit" block busy={busy}>
            {t("가입하기")}
          </Button>
        </form>
        <p className={styles.switch}>
          {t("이미 계정이 있으신가요?")} <Link to="/login">{t("로그인")}</Link>
        </p>
      </main>
    </div>
  );
}
