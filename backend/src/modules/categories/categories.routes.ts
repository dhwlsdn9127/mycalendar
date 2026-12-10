import { Router } from "express";
import { AppError } from "../../lib/errors.ts";
import { parseOrThrow } from "../../lib/validation.ts";
import { categoryNameSchema } from "./categories.schema.ts";
import * as service from "./categories.service.ts";

export const categoriesRouter = Router();

// bigint 범위를 넘는 id가 DB까지 가 500이 되지 않게 형식이 틀리면 404로 처리한다.
function categoryId(raw: string): string {
  if (!/^[1-9]\d{0,17}$/.test(raw))
    throw new AppError("CATEGORY_NOT_FOUND", "category not found");
  return raw;
}

categoriesRouter.get("/categories", async (req, res) => {
  res.json({ items: await service.list(req.userId) });
});

categoriesRouter.post("/categories", async (req, res) => {
  const { name } = parseOrThrow(categoryNameSchema, req.body);
  res.status(201).json(await service.create(req.userId, name));
});

categoriesRouter.patch("/categories/:categoryId", async (req, res) => {
  const id = categoryId(req.params.categoryId);
  const { name } = parseOrThrow(categoryNameSchema, req.body);
  res.json(await service.rename(req.userId, id, name));
});

categoriesRouter.delete("/categories/:categoryId", async (req, res) => {
  await service.remove(req.userId, categoryId(req.params.categoryId));
  res.status(204).end();
});
