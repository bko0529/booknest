import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { deleteExpiredSessions } from "../src/modules/users/auth.repository.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { createAdmin } from "../src/modules/users/users.service.ts";
import { clearDb } from "./clear-db.ts";

const person = { name: "김독서", birthDate: "2000-01-02", phone: "01012345678" };
const email = "reader@example.com";
const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
let userId: number;

async function rows(sql: string): Promise<RowDataPacket[]> {
  const [result] = await pool.query<RowDataPacket[]>(sql);
  return result;
}

const login = (changes: object = {}) =>
  request(app)
    .post("/api/auth/login")
    .send({ email, password, ...changes });
const me = () => request(app).get("/api/users/me");
const failCount = async () => (await rows("SELECT login_fail_count AS count FROM users"))[0]?.count;

async function loginCookie(): Promise<string> {
  const res = await login();
  expect(res.status).toBe(200);
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

async function verify(purpose: string, who = person): Promise<string> {
  const res = await request(app).post("/api/identity-verifications").send({ purpose, ...who });
  expect(res.status).toBe(201);
  return res.body.verificationToken;
}

beforeEach(async () => {
  await clearDb();
  userId = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, nickname: "책벌레", ...person, role: "USER", pointBalance: 0 }),
  );
});

afterAll(() => pool.end());

describe("로그인 (FR-UM-02)", () => {
  it("웹은 쿠키로 토큰을 받고 응답 내용에는 토큰이 없다", async () => {
    const res = await login({ email: " Reader@Example.com " });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { id: userId, nickname: "책벌레", role: "USER" } });
    const cookie = res.headers["set-cookie"]![0]!;
    expect(cookie).toMatch(/^session=[\w-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const [session] = await rows("SELECT token_hash, client FROM sessions");
    expect(session?.client).toBe("WEB");
    expect(cookie).not.toContain(session?.token_hash);
    expect((await rows("SELECT last_active_at FROM users"))[0]?.last_active_at).not.toBeNull();
  });

  it("앱은 응답으로 토큰을 받아 Authorization 헤더로 보낸다", async () => {
    const res = await login({ client: "APP" });
    expect(res.headers["set-cookie"]).toBeUndefined();
    const ok = await me().set("Authorization", `Bearer ${res.body.token}`);
    expect(ok.body).toMatchObject({ id: userId, nickname: "책벌레", role: "USER" });
    // 앱 토큰을 웹 쿠키로 쓸 수 없다.
    expect((await me().set("Cookie", `session=${res.body.token}`)).status).toBe(401);
  });

  it("없는 아이디와 틀린 비밀번호는 같은 응답을 준다", async () => {
    const wrong = await login({ password: "Wrong123!" });
    const nobody = await login({ email: "nobody@example.com" });
    expect(wrong.status).toBe(401);
    expect(nobody.status).toBe(401);
    expect(nobody.body).toEqual(wrong.body);
  });

  it("4번 틀린 뒤 성공하면 실패 횟수를 초기화한다", async () => {
    for (let i = 0; i < 4; i++) expect((await login({ password: "Wrong123!" })).body.code).toBe("LOGIN_FAILED");
    expect(await failCount()).toBe(4);
    expect((await login()).status).toBe(200);
    expect(await failCount()).toBe(0);
  });

  it("5번 연속 틀리면 맞는 비밀번호도 막고, 본인인증을 하면 풀린다", async () => {
    for (let i = 0; i < 4; i++) await login({ password: "Wrong123!" });
    const fifth = await login({ password: "Wrong123!" });
    expect(fifth.status).toBe(403);
    expect(fifth.body.code).toBe("LOGIN_LOCKED");
    expect((await login()).body.code).toBe("LOGIN_LOCKED");

    const other = await verify("UNLOCK_LOGIN", { ...person, name: "이독서" });
    expect((await login({ verificationToken: other })).body.code).toBe("IDENTITY_MISMATCH");
    const wrongPurpose = await verify("SIGNUP");
    expect((await login({ verificationToken: wrongPurpose })).body.code).toBe("IDENTITY_NOT_VERIFIED");

    const token = await verify("UNLOCK_LOGIN");
    expect((await login({ verificationToken: token })).status).toBe(200);
    expect(await failCount()).toBe(0);
  });

  it("본인인증 한 번으로 다시 5번까지만 시도할 수 있다", async () => {
    await pool.query("UPDATE users SET login_fail_count = 5");
    const verificationToken = await verify("UNLOCK_LOGIN");
    const attempt = () => login({ password: "Wrong123!", verificationToken });
    for (let i = 0; i < 4; i++) expect((await attempt()).body.code).toBe("LOGIN_FAILED");
    expect((await attempt()).body.code).toBe("LOGIN_LOCKED");
    expect((await attempt()).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });

  it("틀린 비밀번호를 동시에 20번 보내도 5번까지만 비교한다", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => login({ password: "Wrong123!" })));
    expect(await failCount()).toBe(5);
    expect(results.every((res) => res.status === 401 || res.status === 403)).toBe(true);
    expect((await login()).body.code).toBe("LOGIN_LOCKED");
  });

  it("휴면 회원은 본인인증을 해야 로그인되고 정상 회원으로 바뀐다", async () => {
    await pool.query("UPDATE users SET status = 'DORMANT'");
    expect((await login()).body.code).toBe("ACCOUNT_DORMANT");
    expect(await rows("SELECT id FROM sessions")).toHaveLength(0);
    expect((await login({ verificationToken: await verify("REACTIVATE") })).status).toBe(200);
    expect((await rows("SELECT status FROM users"))[0]?.status).toBe("ACTIVE");
  });

  it("탈퇴한 회원은 로그인할 수 없다", async () => {
    await pool.query("UPDATE users SET status = 'WITHDRAWN'");
    expect((await login()).body.code).toBe("LOGIN_FAILED");
  });

  it("관리자는 웹에서만 로그인한다", async () => {
    const admin = { email: "admin@example.com", password, nickname: "관리자", ...person, phone: "01087654321" };
    await createAdmin(admin);
    const web = await login({ email: admin.email });
    expect(web.body.user.role).toBe("ADMIN");
    expect((await login({ email: admin.email, client: "APP" })).body.code).toBe("ADMIN_WEB_ONLY");
    await expect(createAdmin(admin)).rejects.toMatchObject({ code: "ALREADY_REGISTERED" });
  });
});

describe("로그아웃과 자동 로그아웃 (FR-UM-03)", () => {
  it("로그인하지 않으면 내 정보를 볼 수 없다", async () => {
    expect((await me()).body.code).toBe("LOGIN_REQUIRED");
    expect((await me().set("Cookie", "session=wrong")).status).toBe(401);
  });

  it("로그아웃하면 같은 쿠키를 다시 쓸 수 없고 다른 기기는 유지된다", async () => {
    const cookie = await loginCookie();
    const other = await loginCookie();
    const res = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(204);
    expect(res.headers["set-cookie"]![0]).toMatch(/^session=;/);
    expect((await me().set("Cookie", cookie)).status).toBe(401);
    expect((await me().set("Cookie", other)).status).toBe(200);
    expect((await request(app).post("/api/auth/logout")).status).toBe(204);
  });

  it("앱에서 로그아웃하면 같은 토큰을 다시 쓸 수 없다", async () => {
    const authorization = `Bearer ${(await login({ client: "APP" })).body.token}`;
    expect((await me().set("Authorization", authorization)).status).toBe(200);
    const res = await request(app).post("/api/auth/logout").set("Authorization", authorization);
    expect(res.status).toBe(204);
    expect((await me().set("Authorization", authorization)).body.code).toBe("LOGIN_REQUIRED");
  });

  it.each([
    ["WEB", 30],
    ["APP", 30 * 24 * 60],
  ])("%s은 요청할 때마다 만료 시각이 %i분 뒤로 늘어난다", async (client, minutes) => {
    const res = await login({ client });
    const request = () =>
      client === "APP"
        ? me().set("Authorization", `Bearer ${res.body.token}`)
        : me().set("Cookie", res.headers["set-cookie"]![0]!.split(";")[0]!);
    const left = async () =>
      (await rows("SELECT TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS s FROM sessions"))[0]?.s;
    expect(Math.abs((await left()) - minutes * 60)).toBeLessThanOrEqual(5);

    await pool.query("UPDATE sessions SET expires_at = NOW() + INTERVAL 20 SECOND");
    expect((await request()).status).toBe(200);
    expect(Math.abs((await left()) - minutes * 60)).toBeLessThanOrEqual(5);

    await pool.query("UPDATE sessions SET expires_at = NOW()");
    expect((await request()).status).toBe(401);
  });

  it("만료된 세션만 지운다", async () => {
    await loginCookie();
    await pool.query("UPDATE sessions SET expires_at = NOW() - INTERVAL 1 SECOND");
    await loginCookie();
    expect(await deleteExpiredSessions()).toBe(1);
    expect(await rows("SELECT id FROM sessions")).toHaveLength(1);
  });
});
