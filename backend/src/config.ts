import { z } from "zod";

// 유일한 process.env 접근 지점(PR-40). 값은 출력하지 않고 키 이름만 낸다.
const schema = z.object({
  DATABASE_URL: z
    .string()
    .refine(
      (s) => /^postgres(ql)?:\/\//.test(s) && URL.canParse(s),
      "postgres URL이어야 한다",
    ),
  JWT_ACCESS_SECRET: z
    .string()
    .refine(
      (s) => Buffer.byteLength(s, "utf8") >= 32,
      "32바이트 이상이어야 한다",
    ),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(1).default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(1).default(604800),
  APP_ORIGIN: z
    .string()
    .refine(
      (s) => URL.canParse(s) && new URL(s).origin === s,
      "끝 슬래시 없는 origin이어야 한다",
    ),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000), // Vercel은 PORT를 주지 않는다
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("환경 변수 오류:");
  for (const issue of parsed.error.issues)
    console.error(`- ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
