import request from "supertest";
import { afterAll, beforeEach, expect, it } from "vitest";
import { app } from "../src/app.ts";
import { pool } from "../src/db.ts";
import { terms } from "../src/modules/users/terms.data.ts";
import { addBook, addNew, resetDb } from "./book-fixtures.ts";

// 앱 화면이 부르는 순서대로, 쿠키 없이 앱 토큰만으로 가입부터 탈퇴까지 한다. 자세한 규칙은 기능마다 있는 테스트에서 확인한다.
const person = { name: "김회원", birthDate: "2000-01-02", phone: "01099992222" };
const email = "app@example.com";
let token = "";

beforeEach(resetDb);
afterAll(() => pool.end());

const send = (method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: object) =>
  request(app)[method](path).set("Authorization", `Bearer ${token}`).send(body);

async function verify(purpose: string, phone = person.phone): Promise<string> {
  const res = await request(app).post("/api/identity-verifications").send({ purpose, ...person, phone });
  return res.body.verificationToken;
}

async function login(password: string) {
  const res = await request(app).post("/api/auth/login").send({ email, password, client: "APP" });
  token = res.body.token;
  expect(res.status).toBe(200);
}

it("앱 토큰으로 가입, 마이페이지, 관심 도서, 비밀번호 변경과 재설정, 탈퇴를 한다", async () => {
  const agreements = (await request(app).get("/api/terms")).body.terms;
  expect(agreements).toHaveLength(terms.length);
  const account = { email, password: "Test1234!", nickname: "앱회원" };
  const joined = await request(app)
    .post("/api/users")
    .send({ ...account, ...person, agreements, verificationToken: await verify("SIGNUP") });
  expect(joined.body).toMatchObject({ nickname: "앱회원", pointBalance: 1000 });
  await login("Test1234!");

  expect((await send("get", "/api/users/me")).body).toMatchObject({ ...person, email, role: "USER", pointBalance: 1000 });
  expect((await send("get", "/api/point-histories?page=1")).body.histories).toMatchObject([{ reason: "SIGNUP", amount: 1000 }]);

  const { banks } = (await request(app).get("/api/banks")).body;
  const bank = { bankName: banks[0], accountNumber: "123-456-789012", accountHolder: "김회원" };
  expect((await send("get", "/api/users/me/settlement-account")).body.account).toBeNull();
  expect((await send("put", "/api/users/me/settlement-account", bank)).body.account.bankName).toBe(banks[0]);

  const place = { recipient: "김수령", phone: "010-1234-5678", zipcode: "00101", address: "달빛로 1", addressDetail: "101호" };
  const { id } = (await send("post", "/api/addresses", { ...place, isDefault: true })).body;
  expect((await send("put", `/api/addresses/${id}`, { ...place, addressDetail: "202호", isDefault: true })).status).toBe(204);
  expect((await send("get", "/api/addresses")).body.addresses).toMatchObject([{ id, addressDetail: "202호" }]);
  expect((await send("delete", `/api/addresses/${id}`)).status).toBe(204);

  const bookId = await addBook("달빛 서점");
  await addNew(bookId, "ON_SALE", 8000);
  expect((await send("post", "/api/wishlists", { bookId })).status).toBeLessThan(300);
  expect((await send("put", `/api/wishlists/${bookId}/target-price`, { targetPrice: 5000 })).status).toBeLessThan(300);
  expect((await send("get", `/api/wishlists/${bookId}`)).body).toEqual({ wished: true, targetPrice: 5000 });
  expect((await send("get", "/api/wishlists")).body.books).toMatchObject([{ id: bookId, targetPrice: 5000 }]);
  expect((await send("delete", `/api/wishlists/${bookId}`)).status).toBeLessThan(300);

  const verificationToken = await verify("CHANGE_PHONE", "01099991111");
  expect((await send("patch", "/api/users/me/phone", { verificationToken })).body.phone).toBe("01099991111");

  // 비밀번호를 바꿔도 쓰던 앱의 로그인은 유지되고, 재설정하면 모두 풀린다.
  const change = { currentPassword: "Test1234!", newPassword: "Next1234!" };
  expect((await send("patch", "/api/users/me/password", change)).status).toBe(204);
  expect((await send("get", "/api/users/me")).status).toBe(200);
  const found = await request(app)
    .post("/api/auth/find-email")
    .send({ verificationToken: await verify("FIND_EMAIL", "01099991111") });
  expect(found.body.maskedEmail).toContain("*");
  const reset = await request(app)
    .post("/api/auth/reset-password")
    .send({ verificationToken: await verify("RESET_PASSWORD", "01099991111"), password: "Last1234!" });
  expect(reset.status).toBe(204);
  expect((await send("get", "/api/users/me")).body.code).toBe("LOGIN_REQUIRED");

  await login("Last1234!");
  expect((await send("get", "/api/users/me/withdrawal-blockers")).body.blockers).toEqual([]);
  expect((await send("delete", "/api/users/me")).status).toBe(204);
  expect((await send("get", "/api/users/me")).body.code).toBe("LOGIN_REQUIRED");
});
