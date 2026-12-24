import bcrypt from "bcrypt";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const account = { bankName: "카카오뱅크", accountNumber: "3333012345678", accountHolder: "김독서" };
let userId: number;
let cookie: string;

async function join(email: string, nickname: string, name: string, phone: string) {
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, nickname, name, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return { id, cookie: res.headers["set-cookie"]![0]!.split(";")[0]! };
}

const load = (session = cookie) => request(app).get("/api/users/me/settlement-account").set("Cookie", session);
const save = (body: object, session = cookie) =>
  request(app).put("/api/users/me/settlement-account").set("Cookie", session).send(body);

beforeEach(async () => {
  await clearDb();
  ({ id: userId, cookie } = await join("reader@example.com", "책벌레", "김독서", "01012345678"));
});

afterAll(() => pool.end());

describe("정산 계좌 관리 (FR-UM-06)", () => {
  it("등록하기 전에는 계좌가 없고, 등록하면 조회된다", async () => {
    expect((await load()).body).toEqual({ account: null });
    const res = await save(account);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ account });
    expect((await load()).body).toEqual({ account });
  });

  it("다시 등록하면 새 계좌로 바뀌고, 같은 계좌를 또 보내도 성공한다", async () => {
    await save(account);
    const next = { ...account, bankName: "신한은행", accountNumber: "110123456789" };
    expect((await save(next)).status).toBe(200);
    expect((await save(next)).status).toBe(200);
    expect((await load()).body).toEqual({ account: next });
  });

  it.each(["이독서", "김독", "김독서님", "김 독서"])("예금주가 회원 이름과 다르면 등록하지 않는다: %s", async (accountHolder) => {
    const res = await save({ ...account, accountHolder });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("ACCOUNT_HOLDER_MISMATCH");
    expect((await load()).body).toEqual({ account: null });
  });

  it("예금주가 다르면 이미 등록한 계좌를 그대로 둔다", async () => {
    await save(account);
    await save({ bankName: "우리은행", accountNumber: "1002123456789", accountHolder: "이독서" });
    expect((await load()).body).toEqual({ account });
  });

  it("앞뒤 공백과 풀어쓴 한글은 같은 이름으로 보고, 계좌번호의 -와 공백은 뺀다", async () => {
    const res = await save({
      ...account,
      accountNumber: " 3333-01 2345678 ",
      accountHolder: ` ${"김독서".normalize("NFD")} `,
    });
    expect(res.body).toEqual({ account });
  });

  it("계좌번호는 숫자 10~16자리만 받는다", async () => {
    for (const length of [10, 16]) {
      expect((await save({ ...account, accountNumber: "1".repeat(length) })).status).toBe(200);
    }
    for (const accountNumber of ["1".repeat(9), "1".repeat(17), "12345abcde", "", 3333012345678, undefined]) {
      const res = await save({ ...account, accountNumber });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_INPUT");
    }
  });

  it("목록에 없는 은행이나 빈 예금주는 받지 않는다", async () => {
    for (const bad of [{ bankName: "없는은행" }, { bankName: undefined }, { accountHolder: "  " }, { accountHolder: undefined }]) {
      const res = await save({ ...account, ...bad });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_INPUT");
    }
    expect((await save({ ...account, accountHolder: " " })).body.message).toBe("예금주를 입력해 주세요.");
  });

  it("다른 회원의 계좌는 보이지도 바뀌지도 않는다", async () => {
    const other = await join("other@example.com", "다른회원", "이독서", "01099998888");
    await save(account);
    expect((await load(other.cookie)).body).toEqual({ account: null });
    await save({ ...account, accountHolder: "이독서", userId }, other.cookie);
    expect((await load()).body).toEqual({ account });
  });

  it("로그인하지 않으면 조회도 등록도 할 수 없다", async () => {
    expect((await load("session=wrong")).status).toBe(401);
    expect((await save(account, "session=wrong")).status).toBe(401);
  });

  it("은행 목록을 돌려준다", async () => {
    const res = await request(app).get("/api/banks");
    expect(res.status).toBe(200);
    expect(res.body.banks).toContain("카카오뱅크");
    expect(new Set(res.body.banks).size).toBe(res.body.banks.length);
  });
});
