import { Router } from "express";
import { AppError } from "../../lib/errors.ts";
import { parseOrThrow } from "../../lib/validation.ts";
import {
  completionSchema,
  listQuerySchema,
  occurrencesQuerySchema,
  patchSchema,
  scheduleSchema,
} from "./schedules.schema.ts";
import * as service from "./schedules.service.ts";

export const schedulesRouter = Router();

// bigint 범위를 넘는 id가 DB까지 가 500이 되지 않게 형식이 틀리면 404로 처리한다.
function scheduleId(raw: string): string {
  if (!/^[1-9]\d{0,17}$/.test(raw))
    throw new AppError("SCHEDULE_NOT_FOUND", "schedule not found");
  return raw;
}

schedulesRouter.get("/schedules", async (req, res) => {
  res.json(
    await service.list(req.userId, parseOrThrow(listQuerySchema, req.query)),
  );
});

schedulesRouter.get("/calendar/occurrences", async (req, res) => {
  const range = parseOrThrow(occurrencesQuerySchema, req.query);
  res.json(await service.listOccurrences(req.userId, range));
});

schedulesRouter.post("/schedules", async (req, res) => {
  const input = parseOrThrow(scheduleSchema, req.body);
  res.status(201).json(await service.create(req.userId, input));
});

schedulesRouter.get("/schedules/:scheduleId", async (req, res) => {
  res.json(await service.get(req.userId, scheduleId(req.params.scheduleId)));
});

schedulesRouter.patch("/schedules/:scheduleId", async (req, res) => {
  const id = scheduleId(req.params.scheduleId);
  const patch = parseOrThrow(patchSchema, req.body);
  res.json(await service.update(req.userId, id, patch));
});

schedulesRouter.delete("/schedules/:scheduleId", async (req, res) => {
  await service.remove(req.userId, scheduleId(req.params.scheduleId));
  res.status(204).end();
});

schedulesRouter.put("/schedules/:scheduleId/completion", async (req, res) => {
  const id = scheduleId(req.params.scheduleId);
  const { completed } = parseOrThrow(completionSchema, req.body);
  res.json(await service.setCompletion(req.userId, id, completed));
});
