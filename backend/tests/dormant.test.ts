import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { updateDormantUsers } from "../src/modules/users/dormant.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

const password = "Test1234!";
const email = "sleepy@example.com";
const passwordHash = await bcrypt.hash(password, 4);
let me: number;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const status = async () => (await rows("SELECT status FROM users WHERE id = ?", [me]))[0]!.status;
const notices = () => rows("SELECT type, title, content FROM notifications WHERE user_id = ?", [me]);
const activeAgo = (interval: string) =>
  pool.query(`UPDATE users SET last_active_at = NOW() - INTERVAL ${interval} WHERE id = ?`, [me]);
const noticedAgo = (days: number) =>
  pool.query("UPDATE notifications SET created_at = NOW() - INTERVAL ? DAY WHERE user_id = ?", [days, me]);

beforeEach(async () => {
  await clearDb();
  me = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김독서", nickname: "잠꾸러기", phone: "01012345678",
      birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
});
afterAll(() => pool.end());

describe("최종 접속일 (FR-UM-08)", () => {
  const lastActive = async () => (await rows("SELECT last_active_at AS at FROM users WHERE id = ?", [me]))[0]!.at as Date;

  async function visitAfter(interval: string): Promise<{ before: Date; after: Date }> {
    const res = await request(app).post("/api/auth/login").send({ email, password });
    await activeAgo(interval);
    const before = await lastActive();
    const { body } = await request(app).get("/api/users/me").set("Cookie", res.headers["set-cookie"]![0]!.split(";")[0]!);
    expect(body.id).toBe(me);
    expect(body).not.toHaveProperty("activeLongAgo");
    return { before, after: await lastActive() };
  }

  it("로그인한 상태로 이용하면 하루가 지났을 때 갱신한다", async () => {
    const { before, after } = await visitAfter("1 DAY");
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });

  it("하루가 지나지 않았으면 갱신하지 않는다", async () => {
    const { before, after } = await visitAfter("23 HOUR");
    expect(after).toEqual(before);
  });
});

describe("휴면 안내와 전환 (FR-UM-08)", () => {
  it.each([
    ["1 YEAR + INTERVAL 31 DAY", 0],
    ["1 YEAR + INTERVAL 30 DAY", 1],
    ["1 YEAR + INTERVAL 29 DAY", 1],
  ])("접속한 지 1년이 되기 30일 전부터 안내한다 (NOW() - %s)", async (interval, sent) => {
    await activeAgo(interval);
    await updateDormantUsers();
    expect(await notices()).toHaveLength(sent);
    expect(await status()).toBe("ACTIVE");
  });

  it("한 번만 안내한다", async () => {
    await activeAgo("340 DAY");
    await updateDormantUsers();
    await updateDormantUsers();
    expect(await notices()).toEqual([
      {
        type: "ACCOUNT",
        title: "휴면 회원 전환 안내",
        content: "오랫동안 접속하지 않아 30일 뒤에 휴면 회원으로 바뀝니다. 그 전에 로그인하면 바뀌지 않습니다.",
      },
    ]);
  });

  it("안내한 지 30일이 지나고 1년 동안 접속하지 않았으면 휴면으로 바꾼다", async () => {
    await activeAgo("1 YEAR");
    await updateDormantUsers();
    await noticedAgo(29);
    await updateDormantUsers();
    expect(await status()).toBe("ACTIVE");
    await noticedAgo(30);
    await updateDormantUsers();
    expect(await status()).toBe("DORMANT");
    expect(await notices()).toHaveLength(1);
  });

  it("안내했어도 1년이 되지 않았으면 바꾸지 않는다", async () => {
    await activeAgo("340 DAY");
    await updateDormantUsers();
    await noticedAgo(30);
    await updateDormantUsers();
    expect(await status()).toBe("ACTIVE");
  });

  it("안내를 받은 뒤 접속했으면, 다시 1년이 될 때 새로 안내한다", async () => {
    await activeAgo("340 DAY");
    await updateDormantUsers();
    await noticedAgo(341);
    await updateDormantUsers();
    expect(await notices()).toHaveLength(2);
  });

  it("한 번도 접속하지 않았으면 가입일을 기준으로 한다", async () => {
    await updateDormantUsers();
    expect(await notices()).toHaveLength(0);
    await pool.query("UPDATE users SET created_at = NOW() - INTERVAL 340 DAY, last_active_at = NULL");
    await updateDormantUsers();
    expect(await notices()).toHaveLength(1);
  });

  it.each(["role = 'ADMIN'", "status = 'WITHDRAWN'", "status = 'DORMANT'"])("%s이면 안내하지 않는다", async (change) => {
    await activeAgo("2 YEAR");
    await pool.query(`UPDATE users SET ${change}`);
    await updateDormantUsers();
    expect(await notices()).toHaveLength(0);
  });
});
