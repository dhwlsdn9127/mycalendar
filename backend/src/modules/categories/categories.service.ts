import { pool, withTransaction } from "../../db.ts";
import { AppError } from "../../lib/errors.ts";
import { logger } from "../../lib/logger.ts";
import * as repo from "./categories.repo.ts";

const notFound = () => new AppError("CATEGORY_NOT_FOUND", "category not found");

function mapNameTaken(err: unknown): unknown {
  const e = err as { code?: string; constraint?: string };
  if (e.code === "23505" && e.constraint === "categories_owner_id_name_uq")
    return new AppError("CATEGORY_NAME_TAKEN", "category name already exists");
  return err;
}

export const list = (userId: string) => repo.list(pool, userId);

export async function create(
  userId: string,
  name: string,
): Promise<repo.CategoryItem> {
  try {
    return await repo.insert(pool, userId, name);
  } catch (err) {
    throw mapNameTaken(err);
  }
}

export async function rename(
  userId: string,
  categoryId: string,
  name: string,
): Promise<repo.CategoryItem> {
  let item: repo.CategoryItem | undefined;
  try {
    item = await repo.rename(pool, categoryId, userId, name);
  } catch (err) {
    throw mapNameTaken(err);
  }
  if (!item) throw notFound();
  return item;
}

export async function remove(
  userId: string,
  categoryId: string,
): Promise<void> {
  const moved = await withTransaction(async (c) => {
    const row = await repo.lockOwned(c, categoryId, userId);
    if (!row) throw notFound();
    if (row.is_default)
      throw new AppError(
        "DEFAULT_CATEGORY_UNDELETABLE",
        "default category cannot be deleted",
      );
    const n = await repo.moveSchedulesToDefault(c, categoryId, userId);
    await repo.remove(c, categoryId, userId);
    return n;
  });
  logger.info({ userId, categoryId, moved }, "category deleted");
}
