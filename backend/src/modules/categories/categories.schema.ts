import { z } from "zod";
import { text } from "../../lib/validation.ts";

export const categoryNameSchema = z.object({ name: text(1, 20) });
