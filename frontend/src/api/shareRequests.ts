import { request } from "./client";
import type { Items, ShareBox, ShareRequest, ShareRequestCreateRequest } from "./types";

const base = (id: number) => `/v1/share-requests/${id}`;
const transition = (id: number, verb: string) =>
  request<ShareRequest>(`${base(id)}/${verb}`, { method: "POST" });

export const listShareRequests = (box: ShareBox) =>
  request<Items<ShareRequest>>("/v1/share-requests", { query: { box } }).then((r) => r.items);

export const createShareRequest = (body: ShareRequestCreateRequest) =>
  request<ShareRequest>("/v1/share-requests", { method: "POST", body });

export const approveShareRequest = (id: number, categoryIds: number[]) =>
  request<ShareRequest>(`${base(id)}/approve`, { method: "POST", body: { categoryIds } });

export const rejectShareRequest = (id: number) => transition(id, "reject");
export const cancelShareRequest = (id: number) => transition(id, "cancel");
export const stopSharing = (id: number) => transition(id, "stop");
export const unsubscribe = (id: number) => transition(id, "unsubscribe");

export const replaceSharedCategories = (id: number, categoryIds: number[]) =>
  request<ShareRequest>(`${base(id)}/categories`, { method: "PUT", body: { categoryIds } });
