import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { clearDb } from "./clear-db.ts";

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
const home = {
  recipient: "김수령", phone: "010-1234-5678", zipcode: "00101",
  address: "모의특별시 책방구 달빛로 1", addressDetail: "101호",
};

async function loginAs(nickname: string, phone: string): Promise<string> {
  const email = `${phone}@example.com`;
  await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone, birthDate: "2000-01-02", role: "USER", pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return res.headers["set-cookie"]![0]!.split(";")[0]!;
}
let cookie: string;

type Address = typeof home & { id: number; isDefault: boolean };
const list = async (): Promise<Address[]> =>
  (await request(app).get("/api/addresses").set("Cookie", cookie)).body.addresses;
const add = (changes: object = {}) =>
  request(app).post("/api/addresses").set("Cookie", cookie).send({ ...home, ...changes });
const edit = (id: unknown, changes: object = {}) =>
  request(app).put(`/api/addresses/${id}`).set("Cookie", cookie).send({ ...home, ...changes });
const remove = (id: unknown) => request(app).delete(`/api/addresses/${id}`).set("Cookie", cookie);
const search = (query: string) =>
  request(app).get("/api/address-lookups").query({ query }).set("Cookie", cookie);
const defaults = async () => (await list()).filter((address) => address.isDefault).map((address) => address.id);

beforeEach(async () => {
  await clearDb();
  cookie = await loginAs("배송지", "01011112222");
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => pool.end());

describe("배송지 등록과 조회 (FR-OR-04, FR-OR-05)", () => {
  it("처음 등록한 배송지가 기본 배송지가 되고, 맨 앞에 나온다", async () => {
    const first = await add();
    expect(first.status).toBe(201);
    const second = await add({ recipient: " 이수령 ", phone: "02-123-4567" });
    expect(await list()).toEqual([
      { ...home, id: first.body.id, phone: "01012345678", isDefault: true },
      { ...home, id: second.body.id, recipient: "이수령", phone: "021234567", isDefault: false },
    ]);
  });

  it("기본 배송지는 하나만 둔다", async () => {
    await add();
    const second = (await add({ isDefault: true })).body.id;
    expect(await defaults()).toEqual([second]);
  });

  it("5개까지 등록하고, 6개째는 삭제하도록 안내한다", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await add();
      expect(res.status).toBe(201);
      ids.push(res.body.id);
    }
    const full = await add({ isDefault: true });
    expect([full.status, full.body.code]).toEqual([409, "ADDRESS_FULL"]);
    expect(full.body.message).toContain("삭제");
    expect(await defaults()).toEqual([ids[0]]);
    await remove(ids[1]);
    expect((await add()).status).toBe(201);
  });

  it("동시에 등록해도 5개를 넘지 않고 기본 배송지는 하나이다", async () => {
    const statuses = (await Promise.all(Array.from({ length: 7 }, () => add({ isDefault: true })))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 201, 201, 201, 201, 409, 409]);
    expect(await list()).toHaveLength(5);
    expect(await defaults()).toHaveLength(1);
  });

  it("잘못된 값은 400을 돌려준다", async () => {
    const wrong = [
      { recipient: " " }, { recipient: "가".repeat(51) }, { phone: "1234" }, { zipcode: "" }, { zipcode: "1234" },
      { address: "" }, { addressDetail: "" }, { addressDetail: "가".repeat(201) }, { isDefault: "yes" },
    ];
    for (const changes of wrong) expect((await add(changes)).status, JSON.stringify(changes)).toBe(400);
    expect(await list()).toEqual([]);
  });
});

describe("배송지 수정과 삭제 (FR-OR-05, FR-OR-06)", () => {
  it("내용을 고치고 기본 배송지를 바꾼다", async () => {
    const first = (await add()).body.id;
    const second = (await add()).body.id;
    expect((await edit(second, { addressDetail: "202호", isDefault: true })).status).toBe(204);
    expect((await list())[0]).toMatchObject({ id: second, addressDetail: "202호", isDefault: true });
    expect(await defaults()).toEqual([second]);
    // 바뀐 내용이 없어도 성공한다.
    expect((await edit(first)).status).toBe(204);
    expect((await edit(first)).status).toBe(204);
  });

  it("없는 배송지를 고치려 하면 404이고 기본 배송지는 그대로이다", async () => {
    const id = (await add()).body.id;
    expect((await edit(999999, { isDefault: true })).status).toBe(404);
    expect((await edit("abc")).status).toBe(400);
    expect(await defaults()).toEqual([id]);
  });

  it("기본 배송지를 삭제하면 다른 배송지를 기본으로 바꾸지 않는다", async () => {
    const first = (await add()).body.id;
    const second = (await add()).body.id;
    for (let i = 0; i < 2; i++) expect((await remove(first)).status).toBe(204);
    expect((await list()).map(({ id, isDefault }) => [id, isDefault])).toEqual([[second, false]]);
    // 배송지가 남아 있으면 새로 등록해도 저절로 기본 배송지가 되지 않는다.
    await add();
    expect(await defaults()).toEqual([]);
  });

  it("다른 회원의 배송지는 보거나 고치거나 지울 수 없다", async () => {
    const id = (await add()).body.id;
    cookie = await loginAs("다른회원", "01033334444");
    expect(await list()).toEqual([]);
    expect((await edit(id, { recipient: "침입자" })).status).toBe(404);
    await remove(id);
    const [rows] = await pool.query<RowDataPacket[]>("SELECT recipient FROM addresses WHERE id = ?", [id]);
    expect(rows).toEqual([{ recipient: "김수령" }]);
  });

  it("비회원은 401을 돌려준다", async () => {
    cookie = "";
    const responses = [await add(), await edit(1), await remove(1), await search("달빛로")];
    responses.push(await request(app).get("/api/addresses"));
    expect(responses.map((res) => res.status)).toEqual([401, 401, 401, 401, 401]);
  });
});

describe("주소 조회 (FR-ES-02)", () => {
  it("낱말이 모두 들어 있는 주소의 우편번호와 도로명 주소를 돌려준다", async () => {
    expect((await search("책방구 달빛로")).body.results).toEqual([
      { zipcode: "00101", address: "모의특별시 책방구 달빛로 1" },
      { zipcode: "00102", address: "모의특별시 책방구 달빛로 25" },
    ]);
    expect((await search("없는주소")).body.results).toEqual([]);
    expect((await search(" 달 ")).status).toBe(400);
  });

  it("연결하지 못하면 503으로 알린다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await search("9999");
    expect([res.status, res.body.code]).toEqual([503, "EXTERNAL_API_FAILED"]);
  });
});
