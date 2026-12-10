import { z } from "zod";
import { addFieldIssue, lengthIssue, text } from "../../lib/validation.ts";

export const signupSchema = z.object({
  loginId: text(4, 20).regex(/^[a-z0-9_]+$/),
  // 비밀번호는 trim하지 않는다.
  password: z.string().superRefine((s, ctx) => {
    const len = [...s].length;
    if (len < 8 || len > 64) lengthIssue(ctx, s, 8, 64);
    else if (!/[A-Za-z]/.test(s) || !/\d/.test(s))
      addFieldIssue(ctx, "INVALID_FORMAT");
  }),
  name: text(1, 30),
});

export const loginSchema = z.object({
  loginId: text(1, 20),
  password: z.string().min(1),
});

export type SignupInput = z.output<typeof signupSchema>;
export type LoginInput = z.output<typeof loginSchema>;
