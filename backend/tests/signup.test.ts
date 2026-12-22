import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool } from "../src/db.ts";
import { todayInKorea } from "../src/modules/users/age.ts";
import { deleteExpiredVerifications } from "../src/modules/users/identity.repository.ts";

const person = { name: "김독서", birthDate: "2000-01-02", phone: "01012345678" };
const account = { email: "reader@example.com", password: "Test1234!", nickname: "책벌레" };
const agreements = [
  { type: "TERMS", version: "1.0" },
  { type: "PRIVACY", version: "1.0" },
];

async function rows(sql: string): Promise<RowDataPacket[]> {
  const [result] = await pool.query<RowDataPacket[]>(sql);
  return result;
}

async function verify(who = person): Promise<string> {
  const res = await request(app).post("/api/identity-verifications").send({ purpose: "SIGNUP", ...who });
  expect(res.status).toBe(201);
  return res.body.verificationToken;
}

function signUp(verificationToken: string, changes: object = {}) {
  return request(app)
    .post("/api/users")
    .send({ ...account, ...person, verificationToken, agreements, ...changes });
}

beforeEach(async () => {
  for (const table of ["point_histories", "user_agreements", "identity_verifications", "users"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
});

afterAll(() => pool.end());

describe("약관 조회 (FR-UM-10)", () => {
  it("이용약관과 개인정보 수집·이용의 전체 내용을 돌려준다", async () => {
    const res = await request(app).get("/api/terms");
    expect(res.status).toBe(200);
    expect(res.body.terms.map((term: { type: string }) => term.type)).toEqual(["TERMS", "PRIVACY"]);
    for (const term of res.body.terms) {
      expect(term.version).toBeTruthy();
      expect(term.content.length).toBeGreaterThan(50);
    }
  });
});

describe("본인인증 (FR-ES-01)", () => {
  it("토큰을 주고 DB에는 해시만 남긴다", async () => {
    const token = await verify();
    const [saved] = await rows(
      "SELECT token_hash, TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS seconds FROM identity_verifications",
    );
    expect(saved?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(saved?.token_hash).not.toBe(token);
    expect(saved?.seconds).toBeGreaterThan(590);
    expect(saved?.seconds).toBeLessThanOrEqual(600);
  });

  it("인증에 실패하면 토큰을 주지 않는다", async () => {
    const res = await request(app)
      .post("/api/identity-verifications")
      .send({ purpose: "SIGNUP", ...person, phone: "01012340000" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("IDENTITY_FAILED");
    expect(await rows("SELECT id FROM identity_verifications")).toHaveLength(0);
  });

  it.each([
    ["없는 날짜", { birthDate: "2001-02-29" }],
    ["짧은 전화번호", { phone: "0101234" }],
    ["빈 이름", { name: "  " }],
  ])("%s이면 400을 돌려준다", async (_name, changes) => {
    const res = await request(app)
      .post("/api/identity-verifications")
      .send({ purpose: "SIGNUP", ...person, ...changes });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_INPUT");
  });

  it("만료된 인증 결과만 지운다", async () => {
    await verify();
    await pool.query("UPDATE identity_verifications SET expires_at = NOW() - INTERVAL 1 SECOND");
    await verify();
    expect(await deleteExpiredVerifications()).toBe(1);
    expect(await rows("SELECT id FROM identity_verifications")).toHaveLength(1);
  });
});

describe("회원가입 (FR-UM-01)", () => {
  it("회원, 약관 동의, 적립금 1,000원을 저장한다", async () => {
    const res = await signUp(await verify(), { email: " Reader@Example.com ", phone: "010-1234-5678" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      email: "reader@example.com",
      nickname: "책벌레",
      pointBalance: 1000,
    });

    const [user] = await rows("SELECT *, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth FROM users");
    expect(user).toMatchObject({
      name: "김독서",
      phone: "01012345678",
      birth: "2000-01-02",
      role: "USER",
      status: "ACTIVE",
      point_balance: 1000,
    });
    expect(user?.password_hash).not.toContain(account.password);
    expect(await bcrypt.compare(account.password, user?.password_hash)).toBe(true);
    expect(await rows("SELECT type, version FROM user_agreements ORDER BY type")).toEqual(agreements);
    expect(await rows("SELECT user_id, amount, reason FROM point_histories")).toEqual([
      { user_id: res.body.id, amount: 1000, reason: "SIGNUP" },
    ]);
  });

  it("관리자 권한을 보내도 일반 회원으로 가입된다", async () => {
    const res = await signUp(await verify(), { role: "ADMIN", pointBalance: 999999 });
    expect(res.status).toBe(201);
    expect(await rows("SELECT role, point_balance FROM users")).toEqual([{ role: "USER", point_balance: 1000 }]);
  });

  it.each(["Abcde1!", "Abcdefghijklmn12!", "abcdefgh1", "12345678!", "abcdefgh!", "Abc 1234!", "비밀번호abc1!"])(
    "조건에 맞지 않는 비밀번호 %s는 거절한다",
    async (password) => {
      const res = await signUp("token", { password });
      expect(res.status).toBe(400);
      expect(res.body.message).toContain("8~16자");
    },
  );

  it.each(["Abcde12!", "Abcdefghijklm12!"])("8자와 16자 비밀번호 %s는 받는다", async (password) => {
    expect((await signUp(await verify(), { password })).status).toBe(201);
  });

  it.each([
    ["이용약관", [agreements[1]]],
    ["개인정보 수집·이용", [agreements[0]]],
    ["이용약관", [{ type: "TERMS", version: "0.9" }, agreements[1]]],
  ])("%s에 동의하지 않으면 가입할 수 없다", async (title, changed) => {
    const res = await signUp(await verify(), { agreements: changed });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: "AGREEMENT_REQUIRED", message: `${title} 동의가 필요합니다.` });
    expect(await rows("SELECT id FROM users")).toHaveLength(0);
  });

  it("오늘 만 14세가 된 사람은 가입하고, 하루 모자라면 거절한다", async () => {
    const today = todayInKorea();
    const day = (offset: number) => {
      const date = new Date(`${Number(today.slice(0, 4)) - 14}${today.slice(4)}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + offset);
      return date.toISOString().slice(0, 10);
    };
    const young = { ...person, birthDate: day(1) };
    const rejected = await signUp(await verify(young), young);
    expect(rejected.status).toBe(400);
    expect(rejected.body.code).toBe("UNDER_AGE");

    const old = { ...person, birthDate: day(0) };
    expect((await signUp(await verify(old), old)).status).toBe(201);
  });

  it.each([{ name: "이독서" }, { birthDate: "2000-01-03" }, { phone: "01087654321" }])(
    "본인인증 결과와 다르면 거절한다: %o",
    async (changes) => {
      const res = await signUp(await verify(), changes);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("IDENTITY_MISMATCH");
    },
  );

  it("없는 토큰, 만료된 토큰, 이미 쓴 토큰은 거절한다", async () => {
    expect((await signUp("없는토큰")).body.code).toBe("IDENTITY_NOT_VERIFIED");

    const expired = await verify();
    await pool.query("UPDATE identity_verifications SET expires_at = NOW() - INTERVAL 1 SECOND");
    expect((await signUp(expired)).body.code).toBe("IDENTITY_NOT_VERIFIED");

    const used = await verify();
    expect((await signUp(used)).status).toBe(201);
    expect((await signUp(used)).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });

  it("같은 이메일이나 전화번호로는 다시 가입할 수 없다", async () => {
    await signUp(await verify());

    const other = { ...person, phone: "01087654321" };
    const sameEmail = await signUp(await verify(other), { ...other, email: "READER@example.com", nickname: "다른이" });
    expect(sameEmail.status).toBe(409);
    expect(sameEmail.body.code).toBe("ALREADY_REGISTERED");

    const samePhone = await signUp(await verify(), { email: "other@example.com", nickname: "다른이" });
    expect(samePhone.status).toBe(409);
    expect(samePhone.body.code).toBe("ALREADY_REGISTERED");
  });

  it("닉네임이 겹치면 같은 인증으로 닉네임만 바꿔 다시 가입할 수 있다", async () => {
    await signUp(await verify());
    const other = { ...person, phone: "01087654321", email: "other@example.com" };
    const token = await verify({ ...person, phone: other.phone });

    const taken = await signUp(token, other);
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("NICKNAME_TAKEN");
    expect((await signUp(token, { ...other, nickname: "새닉네임" })).status).toBe(201);
  });

  it("같은 인증으로 동시에 10번 요청해도 한 번만 가입된다", async () => {
    const token = await verify();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        signUp(token, { email: `reader${i}@example.com`, nickname: `책벌레${i}` }),
      ),
    );
    expect(results.filter((res) => res.status === 201)).toHaveLength(1);
    expect(results.filter((res) => res.status === 400)).toHaveLength(9);
    expect(await rows("SELECT id FROM users")).toHaveLength(1);
    expect(await rows("SELECT id FROM point_histories")).toHaveLength(1);
  });
});
