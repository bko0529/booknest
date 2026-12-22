import type { RequestHandler } from "express";
import { z } from "zod";
import { validate } from "../../validate.ts";
import { countUnread, markAllRead } from "./notifications.repository.ts";
import { getNotifications, readNotification } from "./notifications.service.ts";

const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).catch(1) });
const idError = "알림 번호를 확인해 주세요.";
const notificationId = z.coerce.number(idError).int(idError).positive(idError);

export const getNotificationList: RequestHandler = async (req, res) => {
  res.json(await getNotifications(res.locals.user.id, validate(pageSchema, req.query).page));
};

export const getUnreadCount: RequestHandler = async (_req, res) => {
  res.json({ unreadCount: await countUnread(res.locals.user.id) });
};

export const patchNotification: RequestHandler = async (req, res) => {
  await readNotification(res.locals.user.id, validate(notificationId, req.params.id));
  res.status(204).end();
};

export const patchAllNotifications: RequestHandler = async (_req, res) => {
  await markAllRead(res.locals.user.id);
  res.status(204).end();
};
