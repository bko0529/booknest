import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser, replacePassword } from "../src/modules/users/users.repository.ts";

const person = { name: "김독서", birthDate: "2000-01-02", phone: "01012345678" };
const email = "reader@example.com";
const password = "Test1234!";
const newPassword = "Newpass99!";
const newPhone = "01099998888";
const passwordHash = await bcrypt.hash(password, 4);
let userId: number;
let cookie: string;

const login = (value = password) => request(app).post("/api/auth/login").send({ email, password: value });
const me = () => request(app).get("/api/users/me").set("Cookie", cookie);
const patch = (path: string, body: object) =>
  request(app).patch(`/api/users/me/${path}`).set("Cookie", cookie).send(body);

async function verify(changes: object = {}, purpose = "CHANGE_PHONE"): Promise<string> {
  const res = await request(app)
    .post("/api/identity-verifications")
    .send({ purpose, ...person, phone: newPhone, ...changes });
  expect(res.status).toBe(201);
  return res.body.verificationToken;
}

beforeEach(async () => {
  for (const table of ["sessions", "point_histories", "user_agreements", "identity_verifications", "users"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  userId = await withTransaction((conn) =>
    insertUser(conn, { email, passwordHash, nickname: "책벌레", ...person, role: "USER", pointBalance: 1000 }),
  );
  cookie = (await login()).headers["set-cookie"]![0]!.split(";")[0]!;
});

afterAll(() => pool.end());

describe("내 정보 조회 (FR-UM-09)", () => {
  it("내 계정 정보만 돌려주고 비밀번호 해시는 넣지 않는다", async () => {
    const res = await me();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: userId, email, nickname: "책벌레", role: "USER", pointBalance: 1000, ...person });
  });

  it("로그인하지 않으면 조회도 변경도 할 수 없다", async () => {
    cookie = "session=wrong";
    expect((await me()).status).toBe(401);
    expect((await patch("password", { currentPassword: password, newPassword })).status).toBe(401);
    expect((await patch("phone", { verificationToken: await verify() })).status).toBe(401);
  });
});

describe("비밀번호 변경 (FR-UM-05)", () => {
  it("현재 비밀번호가 맞으면 바꾼다", async () => {
    expect((await patch("password", { currentPassword: password, newPassword })).status).toBe(204);
    expect((await login()).body.code).toBe("LOGIN_FAILED");
    expect((await login(newPassword)).status).toBe(200);
  });

  it("현재 비밀번호가 틀리면 바꾸지 않는다", async () => {
    const res = await patch("password", { currentPassword: "Wrong123!", newPassword });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("PASSWORD_MISMATCH");
    expect((await login()).status).toBe(200);
  });

  it("새 비밀번호에는 회원가입과 같은 조건을 쓴다", async () => {
    for (const bad of ["Test12!", "Test1234567890!!!", "Test12345", "12345678!", "Testtest!"]) {
      const res = await patch("password", { currentPassword: password, newPassword: bad });
      expect(res.body.code).toBe("INVALID_INPUT");
    }
  });

  it("5번 연속 틀리면 맞는 비밀번호도 막는다", async () => {
    const wrong = () => patch("password", { currentPassword: "Wrong123!", newPassword });
    for (let i = 0; i < 4; i++) expect((await wrong()).body.code).toBe("PASSWORD_MISMATCH");
    expect((await wrong()).body.code).toBe("PASSWORD_LOCKED");
    const res = await patch("password", { currentPassword: password, newPassword });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("PASSWORD_LOCKED");
  });

  it("4번 틀린 뒤 성공하면 실패 횟수를 초기화한다", async () => {
    await pool.query("UPDATE users SET login_fail_count = 4");
    expect((await patch("password", { currentPassword: password, newPassword })).status).toBe(204);
    const [rows] = await pool.query("SELECT login_fail_count AS count FROM users");
    expect(rows).toEqual([{ count: 0 }]);
  });

  it("확인하는 사이에 비밀번호가 바뀌었으면 덮어쓰지 않는다", async () => {
    expect(await replacePassword(userId, "예전 해시", "새 해시")).toBe(false);
    expect((await login()).status).toBe(200);
  });
});

describe("전화번호 변경 (FR-UM-05)", () => {
  it("본인인증한 번호로 바꾸고 인증은 한 번만 쓴다", async () => {
    const verificationToken = await verify({ phone: "010-9999-8888" });
    const res = await patch("phone", { verificationToken });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ phone: newPhone });
    expect((await me()).body.phone).toBe(newPhone);
    expect((await patch("phone", { verificationToken })).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });

  it.each([
    ["이름", { name: "이독서" }],
    ["생년월일", { birthDate: "2000-01-03" }],
  ])("%s이 회원 정보와 다르면 바꾸지 않는다", async (_name, changes) => {
    const res = await patch("phone", { verificationToken: await verify(changes) });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("IDENTITY_MISMATCH");
    expect((await me()).body.phone).toBe(person.phone);
  });

  it("인증이 없거나 다른 용도이면 거절한다", async () => {
    expect((await patch("phone", {})).body.code).toBe("INVALID_INPUT");
    const verificationToken = await verify({}, "RESET_PASSWORD");
    expect((await patch("phone", { verificationToken })).body.code).toBe("IDENTITY_NOT_VERIFIED");
  });

  it("다른 회원이 쓰는 번호로는 바꿀 수 없다", async () => {
    await withTransaction((conn) =>
      insertUser(conn, {
        email: "other@example.com", passwordHash, nickname: "다른회원", name: "이독서", birthDate: "2001-03-04",
        phone: newPhone, role: "USER", pointBalance: 0,
      }),
    );
    const res = await patch("phone", { verificationToken: await verify() });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PHONE_TAKEN");
    expect((await me()).body.phone).toBe(person.phone);
  });
});
