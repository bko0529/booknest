import { sendEmail } from "../../external/notification.ts";
import { AppError } from "../../middlewares/error.ts";
import {
  findNotifications,
  findRecipients,
  insertNotifications,
  markRead,
  type NewNotification,
} from "./notifications.repository.ts";

const PAGE_SIZE = 20;
// 알림 내용은 300자까지 저장하므로 긴 도서 제목은 줄인다.
const MAX_TITLE = 50;
export const shorten = (title: string) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE)}…` : title);

export async function getNotifications(userId: number, page: number) {
  return { ...(await findNotifications(userId, page, PAGE_SIZE)), page, pageSize: PAGE_SIZE };
}

export async function readNotification(userId: number, id: number): Promise<void> {
  if (!(await markRead(userId, id))) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "알림을 찾을 수 없습니다.");
  }
}

// 알림함에 저장하고 이메일도 보낸다 (FR-UM-11, FR-ES-07).
// 원래 처리(입고, 주문 등)를 저장한 뒤에 부른다. 알림에 실패해도 오류를 던지지 않고 기록만 남긴다.
export async function notify(userIds: number[], notification: NewNotification): Promise<void> {
  if (userIds.length === 0) return;
  try {
    const recipients = await findRecipients(userIds);
    if (recipients.length === 0) return;
    await insertNotifications(recipients.map(({ id }) => id), notification);
    // 받는 사람이 많아도 화면이 기다리지 않게, 이메일이 끝나기 전에 돌아간다.
    void sendEmails(recipients.map(({ email }) => email), notification);
  } catch (error) {
    console.error("알림 저장 실패:", error);
  }
}

async function sendEmails(emails: string[], { title, content }: NewNotification): Promise<void> {
  for (const email of emails) {
    // 실패 원인은 외부 API 공통 틀이 기록한다. 한 명이 실패해도 나머지에게는 보낸다.
    await sendEmail({ email, title, content }).catch(() => {});
  }
}
