import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { updateLastActive } from "../src/modules/users/auth.repository.ts";
import { maskEmail } from "../src/modules/users/auth.service.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";

const person = { name: "김독서", birthDate: "2000-01-02", phone: "01012345678" };
const other = { name: "이독서", birthDate: "2001-03-04", phone: "01087654321" };
const email = "reader@example.com";
const oldPassword = "Test1234!";
const newPassword = "Newpass99!";
const passwordHash = await bcrypt.hash(oldPassword, 4);
let userId: number;

const post = (path: string, body: object) => request(app).post(`/api/${path}`).send(body);
const login = (changes: object = {}) => post("auth/login", { email, password: oldPassword, ...changes });
const meStatus = async (cookie: string) => (await request(app).get("/api/users/me").set("Cookie", cookie)).status;

async function verify(purpose: string, who: object = person): Promise<string> {
  const res = await post("identity-verifications", { purpose, ...who });
  expect(res.status).toBe(201);
  return res.body.verificationToken;
}

async function loginCookie(account = email): Promise<string> {
  const res = await login({ email: account });
  expect(res.status).toBe(200);
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}

beforeEach(async () => {
  for (const table of ["sessions", "point_histories", "user_agreements", "identity_verifications", "users"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  userId = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, nickname: "책벌레", ...person, role: "USER", pointBalance: 0 }),
  );
});

afterAll(() => pool.end());

describe("아이디 찾기 (FR-UM-04)", () => {
  it("아이디를 일부 가려서 돌려주고 인증은 한 번만 쓴다", async () => {
    const verificationToken = await verify("FIND_EMAIL");
    const res = await post("auth/find-email", { verificationToken });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ maskedEmail: "re***@example.com" });
    expect((await post("auth/find-email", { verificationToken })).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });

  it.each([
    ["a@b.co", "***@b.co"],
    ["ab@b.co", "a***@b.co"],
    ["abc@b.co", "a***@b.co"],
    ["abcd@b.co", "ab***@b.co"],
  ])("%s는 %s로 가린다", (input, masked) => expect(maskEmail(input)).toBe(masked));

  it.each([
    ["가입하지 않은 사람", other],
    ["전화번호만 같은 사람", { ...person, name: "이독서" }],
    ["생년월일이 다른 사람", { ...person, birthDate: "2000-01-03" }],
  ])("%s에게는 계정이 없다고 답한다", async (_name, who) => {
    const res = await post("auth/find-email", { verificationToken: await verify("FIND_EMAIL", who) });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("ACCOUNT_NOT_FOUND");
  });

  it("탈퇴한 회원은 찾을 수 없다", async () => {
    await pool.query("UPDATE users SET status = 'WITHDRAWN'");
    const res = await post("auth/find-email", { verificationToken: await verify("FIND_EMAIL") });
    expect(res.body.code).toBe("ACCOUNT_NOT_FOUND");
  });

  it("인증이 없거나 만료되면 거절한다", async () => {
    expect((await post("auth/find-email", {})).body.code).toBe("INVALID_INPUT");
    const verificationToken = await verify("FIND_EMAIL");
    await pool.query("UPDATE identity_verifications SET expires_at = NOW()");
    expect((await post("auth/find-email", { verificationToken })).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });
});

describe("비밀번호 재설정 (FR-UM-04)", () => {
  it("새 비밀번호로 바꾸고 그 회원의 로그인만 모두 해제한다", async () => {
    await withTransaction((conn) =>
      insertUser(conn, {
        ...other, email: "other@example.com", passwordHash, nickname: "다른회원", role: "USER", pointBalance: 0,
      }),
    );
    const mine = [await loginCookie(), await loginCookie()];
    const others = await loginCookie("other@example.com");

    const verificationToken = await verify("RESET_PASSWORD");
    const res = await post("auth/reset-password", { verificationToken, password: newPassword });
    expect(res.status).toBe(204);
    for (const cookie of mine) expect(await meStatus(cookie)).toBe(401);
    expect(await meStatus(others)).toBe(200);
    expect((await login()).body.code).toBe("LOGIN_FAILED");
    expect((await login({ password: newPassword })).status).toBe(200);
    expect((await login({ email: "other@example.com" })).status).toBe(200);
  });

  it("비밀번호 조건은 회원가입과 같고, 틀려도 인증은 남는다", async () => {
    const verificationToken = await verify("RESET_PASSWORD");
    for (const password of ["Test12!", "Test1234567890!!!", "Test12345", "12345678!", "Testtest!"]) {
      expect((await post("auth/reset-password", { verificationToken, password })).body.code).toBe("INVALID_INPUT");
    }
    expect((await post("auth/reset-password", { verificationToken, password: newPassword })).status).toBe(204);
  });

  it("인증 하나를 동시에 여러 번 써도 한 번만 바뀐다", async () => {
    const verificationToken = await verify("RESET_PASSWORD");
    const results = await Promise.all(
      [1, 2, 3].map((n) => post("auth/reset-password", { verificationToken, password: `Newpass9${n}!` })),
    );
    expect(results.map((res) => res.status).sort()).toEqual([204, 400, 400]);
  });

  it("다른 용도의 인증으로는 바꿀 수 없다", async () => {
    const verificationToken = await verify("FIND_EMAIL");
    const res = await post("auth/reset-password", { verificationToken, password: newPassword });
    expect(res.body.code).toBe("IDENTITY_NOT_VERIFIED");
    expect((await login()).status).toBe(200);
  });

  it("5회 실패로 막힌 로그인도 풀린다", async () => {
    await pool.query("UPDATE users SET login_fail_count = 5");
    await post("auth/reset-password", { verificationToken: await verify("RESET_PASSWORD"), password: newPassword });
    expect((await login({ password: newPassword })).status).toBe(200);
  });

  it("휴면 회원은 재설정해도 휴면이 풀리지 않는다", async () => {
    await pool.query("UPDATE users SET status = 'DORMANT'");
    const verificationToken = await verify("RESET_PASSWORD");
    expect((await post("auth/reset-password", { verificationToken, password: newPassword })).status).toBe(204);
    expect((await login({ password: newPassword })).body.code).toBe("ACCOUNT_DORMANT");
  });

  it("로그인하는 사이에 비밀번호가 바뀌면 옛 비밀번호의 로그인을 끝내지 않는다", async () => {
    expect(await withTransaction((conn) => updateLastActive(conn, userId, passwordHash))).toBe(true);
    await post("auth/reset-password", { verificationToken: await verify("RESET_PASSWORD"), password: newPassword });
    expect(await withTransaction((conn) => updateLastActive(conn, userId, passwordHash))).toBe(false);
    const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM sessions");
    expect(rows).toHaveLength(0);
  });
});
