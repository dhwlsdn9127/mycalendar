import type { Db } from "../../db.ts";

export type CategoryItem = {
  categoryId: number;
  name: string;
  isDefault: boolean;
  scheduleCount: number;
};

const ITEM = `json_build_object('categoryId', c.category_id, 'name', c.name,
  'isDefault', c.is_default,
  'scheduleCount', (SELECT count(*)::int FROM schedules s WHERE s.category_id = c.category_id))`;

export async function list(db: Db, ownerId: string): Promise<CategoryItem[]> {
  const { rows } = await db.query<{ item: CategoryItem }>(
    `SELECT ${ITEM} AS item FROM categories c WHERE c.owner_id = $1 ORDER BY c.category_id`,
    [ownerId],
  );
  return rows.map((r) => r.item);
}

export async function insert(
  db: Db,
  ownerId: string,
  name: string,
): Promise<CategoryItem> {
  const { rows } = await db.query<{ item: CategoryItem }>(
    `INSERT INTO categories AS c (owner_id, name) VALUES ($1, $2)
     RETURNING json_build_object('categoryId', c.category_id, 'name', c.name,
       'isDefault', c.is_default, 'scheduleCount', 0) AS item`,
    [ownerId, name],
  );
  return rows[0]!.item;
}

export async function rename(
  db: Db,
  categoryId: string,
  ownerId: string,
  name: string,
): Promise<CategoryItem | undefined> {
  const { rows } = await db.query<{ item: CategoryItem }>(
    `UPDATE categories c SET name = $3
     WHERE c.category_id = $1 AND c.owner_id = $2
     RETURNING ${ITEM} AS item`,
    [categoryId, ownerId, name],
  );
  return rows[0]?.item;
}

// 삭제 동안 행을 잠가 기본 카테고리 여부를 확정한다.
export async function lockOwned(
  db: Db,
  categoryId: string,
  ownerId: string,
): Promise<{ is_default: boolean } | undefined> {
  const { rows } = await db.query<{ is_default: boolean }>(
    "SELECT is_default FROM categories WHERE category_id = $1 AND owner_id = $2 FOR UPDATE",
    [categoryId, ownerId],
  );
  return rows[0];
}

export async function moveSchedulesToDefault(
  db: Db,
  categoryId: string,
  ownerId: string,
): Promise<number> {
  const res = await db.query(
    `UPDATE schedules SET category_id =
       (SELECT category_id FROM categories WHERE owner_id = $2 AND is_default)
     WHERE category_id = $1 AND owner_id = $2`,
    [categoryId, ownerId],
  );
  return res.rowCount ?? 0;
}

export async function remove(
  db: Db,
  categoryId: string,
  ownerId: string,
): Promise<void> {
  await db.query(
    "DELETE FROM categories WHERE category_id = $1 AND owner_id = $2",
    [categoryId, ownerId],
  );
}
