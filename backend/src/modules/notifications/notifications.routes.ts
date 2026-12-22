import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import {
  getNotificationList,
  getUnreadCount,
  patchAllNotifications,
  patchNotification,
} from "./notifications.controller.ts";

export const notificationsRouter = Router();

notificationsRouter.use(requireLogin);
notificationsRouter.get("/", getNotificationList);
notificationsRouter.get("/unread-count", getUnreadCount);
// 바꿀 수 있는 것은 읽음뿐이라 보낼 내용이 없다.
notificationsRouter.patch("/", patchAllNotifications);
notificationsRouter.patch("/:id", patchNotification);
