import { request } from "./client";
import type { Category, Items } from "./types";

export const listCategories = () => request<Items<Category>>("/v1/categories").then((r) => r.items);

export const createCategory = (name: string) =>
  request<Category>("/v1/categories", { method: "POST", body: { name } });

export const updateCategory = (categoryId: number, name: string) =>
  request<Category>(`/v1/categories/${categoryId}`, { method: "PATCH", body: { name } });

export const deleteCategory = (categoryId: number) =>
  request<void>(`/v1/categories/${categoryId}`, { method: "DELETE" });
