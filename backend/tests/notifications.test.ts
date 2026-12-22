import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { deleteOldNotifications } from "../src/modules/notifications/notifications.repository.ts";
import { notify } from "../src/modules/notifications/notifications.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { addBook, addMemberBook, addNew, insert, resetDb } from "./book-fixtures.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let count = 0;

async function addUser(changes: { email?: string; role?: "USER" | "ADMIN" } = {}): Promise<number> {
  const n = ++count;
  return withTransaction((conn) =>
    insertUser(conn, {
      email: `user${n}@example.com`, passwordHash, name: "김회원", nickname: `회원${n}`,
      phone: `0105${String(n).padStart(7, "0")}`, birthDate: "2000-01-02", role: "USER", pointBalance: 0, ...changes,
    }),
  );
}
async function login(id: number): Promise<string> {
  const [users] = await pool.query<RowDataPacket[]>("SELECT email FROM users WHERE id = ?", [id]);
  const res = await request(app).post("/api/auth/login").send({ email: users[0]!.email, password });
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}
const saved = async (userId: number) =>
  (await pool.query<RowDataPacket[]>("SELECT * FROM notifications WHERE user_id = ? ORDER BY id", [userId]))[0];
const addNotification = (userId: number, changes: object = {}) =>
  insert("notifications", { user_id: userId, type: "ORDER", title: "제목", content: "내용", ...changes });

let me: number;
let cookie: string;
const get = (path = "") => request(app).get(`/api/notifications${path}`).set("Cookie", cookie);
const patch = (path = "") => request(app).patch(`/api/notifications${path}`).set("Cookie", cookie);

beforeEach(async () => {
  await resetDb();
  me = await addUser();
  cookie = await login(me);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => pool.end());

describe("알림함 (FR-UM-11)", () => {
  it("내 알림만 최신순으로 20개씩 보여준다", async () => {
    await addNotification(await addUser());
    for (let i = 1; i <= 21; i++) await addNotification(me, { title: `알림 ${i}`, link_path: "/books/1" });
    const newest = await addNotification(me, { title: "가장 최근", created_at: new Date(Date.now() + 60_000) });
    await addNotification(me, { title: "가장 오래됨", created_at: new Date("2026-01-01") });

    const first = (await get()).body;
    expect(first).toMatchObject({ total: 23, unreadCount: 23, page: 1, pageSize: 20 });
    expect(first.notifications).toHaveLength(20);
    expect(first.notifications[0]).toEqual({
      id: newest, type: "ORDER", title: "가장 최근", content: "내용", linkPath: null, read: false,
      createdAt: expect.any(String),
    });
    expect(first.notifications[1]).toMatchObject({ title: "알림 21", linkPath: "/books/1" });
    const second = (await get("?page=2")).body.notifications;
    expect(second.map((item: { title: string }) => item.title)).toEqual(["알림 2", "알림 1", "가장 오래됨"]);
  });

  it("누른 알림만 읽음으로 바꾸고, 다시 눌러도 처음 읽은 시각을 남긴다", async () => {
    const id = await addNotification(me);
    await addNotification(me);
    expect((await patch(`/${id}`)).status).toBe(204);
    expect((await get("/unread-count")).body).toEqual({ unreadCount: 1 });
    expect((await get()).body.notifications.map((item: { read: boolean }) => item.read)).toEqual([false, true]);

    await pool.query("UPDATE notifications SET read_at = '2026-01-02 03:04:05' WHERE id = ?", [id]);
    const [before] = await saved(me);
    expect((await patch(`/${id}`)).status).toBe(204);
    expect((await saved(me))[0]!.read_at).toEqual(before!.read_at);
  });

  it("모든 알림을 한 번에 읽음으로 바꾸고 다른 회원의 알림은 그대로 둔다", async () => {
    const other = await addUser();
    await addNotification(other);
    await addNotification(me);
    await addNotification(me);
    expect((await patch()).status).toBe(204);
    expect((await get("/unread-count")).body).toEqual({ unreadCount: 0 });
    expect((await saved(other))[0]!.read_at).toBeNull();
    // 읽을 알림이 없어도 오류가 아니다.
    expect((await patch()).status).toBe(204);
  });

  it("다른 회원의 알림은 읽음으로 바꿀 수 없다", async () => {
    const other = await addUser();
    const id = await addNotification(other);
    const res = await patch(`/${id}`);
    expect([res.status, res.body.code]).toEqual([404, "NOTIFICATION_NOT_FOUND"]);
    expect((await saved(other))[0]!.read_at).toBeNull();
    expect((await patch("/abc")).status).toBe(400);
  });

  it("로그인해야 쓸 수 있다", async () => {
    for (const res of [
      await request(app).get("/api/notifications"),
      await request(app).get("/api/notifications/unread-count"),
      await request(app).patch("/api/notifications"),
      await request(app).patch("/api/notifications/1"),
    ]) expect(res.status).toBe(401);
  });

  it("저장한 지 90일이 지난 알림만 지운다", async () => {
    await addNotification(me, { title: "지남" });
    await addNotification(me, { title: "아직" });
    await pool.query("UPDATE notifications SET created_at = NOW() - INTERVAL 90 DAY WHERE title = '지남'");
    await pool.query("UPDATE notifications SET created_at = NOW() - INTERVAL 90 DAY + INTERVAL 1 MINUTE WHERE title = '아직'");
    expect(await deleteOldNotifications()).toBe(1);
    expect((await saved(me)).map((row) => row.title)).toEqual(["아직"]);
  });
});

describe("알림 보내기 (FR-ES-07)", () => {
  const notification = { type: "ACCOUNT", title: "안내", content: "내용", linkPath: null } as const;

  it("이메일을 보내지 못해도 알림함에는 저장한다", async () => {
    const failing = await addUser({ email: "notify-error@example.com" });
    await notify([failing, me], notification);
    expect(await saved(failing)).toHaveLength(1);
    expect(await saved(me)).toHaveLength(1);
    await vi.waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("알림 호출 실패"), expect.any(Error)),
    );
  });

  it("탈퇴한 회원에게는 보내지 않고, 휴면 회원에게는 보낸다", async () => {
    const [withdrawn, dormant] = [await addUser(), await addUser()];
    await pool.query("UPDATE users SET status = 'WITHDRAWN' WHERE id = ?", [withdrawn]);
    await pool.query("UPDATE users SET status = 'DORMANT' WHERE id = ?", [dormant]);
    await notify([withdrawn, dormant], notification);
    expect(await saved(withdrawn)).toHaveLength(0);
    expect(await saved(dormant)).toHaveLength(1);
    await notify([withdrawn], notification);
    await notify([], notification);
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("관심 도서 재입고 알림 (FR-SC-08, FR-MF-05)", () => {
  let admin: string;
  const restock = (bookId: number, quantity = 1) =>
    request(app).post(`/api/admin/books/${bookId}/restocks`).set("Cookie", admin).send({ quantity });
  const wish = (userId: number, bookId: number) => insert("wishlists", { user_id: userId, book_id: bookId });

  beforeEach(async () => {
    admin = await login(await addUser({ role: "ADMIN" }));
  });

  it("품절인 책이 들어오면 관심 도서로 등록한 회원에게만 알린다", async () => {
    const other = await addUser();
    const bookId = await addBook("달빛 서점");
    await addNew(bookId, "SOLD_OUT");
    await addMemberBook(bookId);
    await wish(me, bookId);
    await wish(other, await addBook("다른 책"));

    const res = await restock(bookId, 3);
    expect(res.body).toEqual({ stock: 3, status: "ON_SALE" });
    expect(await saved(me)).toMatchObject([
      { type: "WISHLIST", title: "관심 도서 재입고", content: "「달빛 서점」 새 책이 다시 들어왔습니다.", link_path: `/books/${bookId}`, read_at: null },
    ]);
    expect(await saved(other)).toHaveLength(0);
  });

  it("제목이 200자인 책도 알린다", async () => {
    const bookId = await addBook("가".repeat(200));
    await addNew(bookId, "SOLD_OUT");
    await wish(me, bookId);
    expect((await restock(bookId)).status).toBe(200);
    expect(await saved(me)).toHaveLength(1);
  });

  it("동시에 두 번 입고해도 한 번만 알린다", async () => {
    const bookId = await addBook("책");
    await addNew(bookId, "SOLD_OUT");
    await wish(me, bookId);
    await Promise.all([restock(bookId), restock(bookId), restock(bookId)]);
    expect(await saved(me)).toHaveLength(1);
  });

  it("판매 중이거나 판매 중지한 책을 입고하거나, 입고에 실패하면 알리지 않는다", async () => {
    const selling = await addBook("판매 중");
    await addNew(selling);
    const stopped = await addBook("판매 중지");
    await insert("products", { book_id: stopped, type: "NEW", price: 18000, stock: 0, status: "STOPPED" });
    const soldOut = await addBook("품절");
    await addNew(soldOut, "SOLD_OUT");
    for (const bookId of [selling, stopped, soldOut]) await wish(me, bookId);
    expect((await restock(selling)).status).toBe(200);
    expect((await restock(stopped)).status).toBe(200);
    expect((await restock(soldOut, 1_000_001)).status).toBe(400);
    expect(await saved(me)).toHaveLength(0);
  });
});
