import js from "@eslint/js";
import tseslint from "typescript-eslint";

// process.env는 config.ts(와 migrate 스크립트)에서만 읽는다(PR-40).
const noProcessEnv = {
  "no-restricted-properties": ["error", { object: "process", property: "env", message: "process.env는 src/config.ts에서만 읽는다." }],
  "no-restricted-imports": [
    "error",
    { paths: [{ name: "node:process", importNames: ["env", "default"], message: "process.env는 src/config.ts에서만 읽는다." }] },
  ],
};

export default tseslint.config(
  { ignores: ["node_modules"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ["**/*.ts"], rules: noProcessEnv },
  {
    files: ["src/config.ts", "scripts/migrate.ts"],
    rules: { "no-restricted-properties": "off", "no-restricted-imports": "off" },
  },
);
