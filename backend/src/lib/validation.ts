import { z } from "zod";
import { AppError, type FieldErrorCode } from "./errors.ts";

type Ctx = z.RefinementCtx;

// 필드 오류 코드를 실은 custom issue 한 줄 헬퍼. parseOrThrow가 fields로 옮긴다.
// path는 현재 위치 기준 하위 경로(객체 단위 superRefine에서 필드를 가리킬 때).
export function addFieldIssue(
  ctx: Ctx,
  fieldCode: FieldErrorCode,
  path?: PropertyKey[],
): void {
  ctx.addIssue({ code: "custom", params: { fieldCode }, path });
}

// 길이는 코드 포인트 기준(PR-46). zod의 min/max는 UTF-16 단위라 쓰지 않는다.
export function lengthIssue(
  ctx: Ctx,
  value: string,
  min: number,
  max: number,
): void {
  const len = [...value].length;
  if (len === 0) addFieldIssue(ctx, "REQUIRED");
  else if (len < min) addFieldIssue(ctx, "TOO_SHORT");
  else if (len > max) addFieldIssue(ctx, "TOO_LONG");
}

export function text(min: number, max: number) {
  return z
    .string()
    .trim()
    .superRefine((s, ctx) => lengthIssue(ctx, s, min, max));
}

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let cur = input;
  for (const key of path) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[key];
  }
  return cur;
}

export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields: Record<string, FieldErrorCode> = {};
  for (const issue of result.error.issues) {
    if (issue.path.length === 0) continue;
    const key = issue.path.join(".");
    if (key in fields) continue;
    let code: FieldErrorCode = "INVALID_FORMAT";
    if (issue.code === "custom") {
      const p = (issue as { params?: { fieldCode?: FieldErrorCode } }).params;
      code = p?.fieldCode ?? "INVALID_FORMAT";
    } else if (valueAt(input, issue.path) == null) {
      // 값이 없으면 타입·enum 등 어떤 기본 검사든 REQUIRED
      code = "REQUIRED";
    } else if (issue.code === "too_small") code = "TOO_SHORT";
    else if (issue.code === "too_big") code = "TOO_LONG";
    fields[key] = code;
  }
  throw new AppError(
    "VALIDATION_FAILED",
    "validation failed",
    Object.keys(fields).length > 0 ? fields : undefined,
  );
}
