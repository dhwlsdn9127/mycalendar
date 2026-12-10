import { LANGS, setLang, t, useLang, type Lang } from "../i18n";

export function LanguageSelect({ className }: { className?: string }) {
  const lang = useLang();
  return (
    <select
      className={className}
      aria-label={t("언어")}
      value={lang}
      onChange={(e) => setLang(e.target.value as Lang)}
    >
      {LANGS.map((l) => (
        <option key={l.code} value={l.code}>
          {l.label}
        </option>
      ))}
    </select>
  );
}
