import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["node_modules", "dist", "coverage"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    rules: {
      "no-console": "error", // 로깅은 lib/logger.ts만(예외는 아래)
      // PR-18: 캘린더 라이브러리는 CalendarView 한 파일에서만 import한다.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@fullcalendar/*"],
              message: "FullCalendar는 features/calendar/CalendarView.tsx에서만 import한다(PR-18).",
            },
          ],
        },
      ],
      // PR-16: HTTP 호출은 api/client.ts에서만 한다.
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "fetch는 src/api/client.ts에서만 쓴다(PR-16)." },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "fetch",
          message: "fetch는 src/api/client.ts에서만 쓴다(PR-16).",
        },
        {
          object: "globalThis",
          property: "fetch",
          message: "fetch는 src/api/client.ts에서만 쓴다(PR-16).",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "dangerouslySetInnerHTML 금지(XSS).",
        },
      ],
    },
  },
  {
    files: ["src/api/client.ts"],
    rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" },
  },
  { files: ["src/lib/logger.ts"], rules: { "no-console": "off" } },
  {
    files: ["src/features/calendar/CalendarView.tsx"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["src/**/*.test.{ts,tsx}", "src/test/**"],
    rules: { "no-restricted-globals": "off", "no-restricted-properties": "off" },
  },
  { files: ["*.config.{js,ts}"], languageOptions: { globals: globals.node } },
);
