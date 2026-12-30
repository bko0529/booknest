import { existsSync, readdirSync } from "node:fs";
import bcrypt from "bcrypt";
import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool, withTransaction } from "../src/db.ts";
import * as ai from "../src/external/ai.ts";
import { koreanDate } from "../src/format-date.ts";
import { insertUser } from "../src/modules/users/users.repository.ts";
import { uploadFolder } from "../src/uploads.ts";
import { resetDb } from "./book-fixtures.ts";

// 모의 구현을 그대로 쓰면서, 무엇을 보냈는지 보고 답도 바꿀 수 있게 한다.
vi.mock("../src/external/ai.ts", async (original) => {
  const real = await original<typeof ai>();
  return { ...real, describeCondition: vi.fn(real.describeCondition), judgeGrade: vi.fn(real.judgeGrade) };
});
const describeCondition = vi.mocked(ai.describeCondition);
const judgeGrade = vi.mocked(ai.judgeGrade);

const password = "Test1234!";
const passwordHash = await bcrypt.hash(password, 4);
// 크기를 5로 나눈 나머지로 모의 답이 정해진다. 0 최상, 1 상, 2 중, 3 매입 불가, 4 판단하지 못함
const jpg = (answer: number, text = "") => {
  const data = Buffer.alloc(100 + answer, 1);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(data);
  data.write(text, 10);
  return data;
};
let me: number;
let cookie: string;
let count = 0;

const rows = async (sql: string, values: unknown[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];
const ask = (path: string, images: Buffer[] = [jpg(1)], who = cookie) => {
  const form = request(app).post(path).set("Cookie", who);
  images.forEach((image, i) => form.attach("images", image, `내 책 ${i}.jpg`));
  return form;
};
const draft = (images?: Buffer[], who?: string) => ask("/api/ai-descriptions", images, who);
const grade = (images?: Buffer[], who?: string) => ask("/api/ai-grades", images, who);
const consent = async (who = cookie) => (await request(app).get("/api/users/me/ai-consent").set("Cookie", who)).body;
const agree = (version = "1.0", who = cookie) =>
  request(app).put("/api/users/me/ai-consent").set("Cookie", who).send({ version });
const used = () => rows("SELECT feature FROM ai_usages WHERE user_id = ? ORDER BY id", [me]);
async function use(times: number, at: Date): Promise<void> {
  for (let i = 0; i < times; i++) {
    await pool.query("INSERT INTO ai_usages (user_id, feature, created_at) VALUES (?, 'SEARCH', ?)", [me, at]);
  }
}

async function join(nickname: string, role: "USER" | "ADMIN" = "USER"): Promise<[number, string]> {
  const email = `ai${++count}@example.com`;
  const id = await withTransaction((conn) =>
    insertUser(conn, {
      email, passwordHash, name: "김회원", nickname, phone: `0103000${String(count).padStart(4, "0")}`,
      birthDate: "2000-01-02", role, pointBalance: 0,
    }),
  );
  const res = await request(app).post("/api/auth/login").send({ email, password });
  return [id, res.headers["set-cookie"]![0]!.split(";")[0]!];
}

beforeEach(async () => {
  await resetDb();
  vi.clearAllMocks();
  [me, cookie] = await join("책방주인");
});
afterAll(() => pool.end());

describe("전송 동의 (FR-ES-09)", () => {
  it("동의하지 않으면 AI로 보내지 않고, 동의하면 쓸 수 있다", async () => {
    expect(await consent()).toMatchObject({ agreed: false, version: "1.0", title: expect.any(String), content: expect.any(String) });
    for (const res of [await draft(), await grade()]) expect([res.status, res.body.code]).toEqual([403, "AI_CONSENT_REQUIRED"]);
    expect(describeCondition).not.toHaveBeenCalled();
    expect(judgeGrade).not.toHaveBeenCalled();
    expect(await used()).toEqual([]);

    expect((await agree("0.9")).body.code).toBe("TERM_CHANGED");
    expect((await agree()).status).toBe(204);
    expect((await agree()).status).toBe(204);
    expect((await consent()).agreed).toBe(true);
    expect((await draft()).status).toBe(200);
  });

  it("예전 내용에 동의했으면 다시 동의를 받는다. 다른 회원의 동의는 상관없다", async () => {
    await pool.query("INSERT INTO user_agreements (user_id, type, version) VALUES (?, 'AI_SEND', '0.9'), (?, 'TERMS', '1.0')", [me, me]);
    const [, other] = await join("다른이");
    await agree("1.0", other);
    expect((await grade()).body.code).toBe("AI_CONSENT_REQUIRED");
    expect((await grade([jpg(1)], other)).status).toBe(200);
  });
});

describe("AI 판매 글 작성 (FR-MK-20)", () => {
  beforeEach(() => agree());

  it("사진만 보내 초안을 만들고, 사진과 초안을 저장하지 않는다", async () => {
    const folder = uploadFolder("products");
    const files = () => (existsSync(folder) ? readdirSync(folder).length : 0);
    const before = files();
    const res = await draft([jpg(1), jpg(2)]);
    expect(res.body).toEqual({ description: expect.stringContaining("모서리에 약간 닳은 흔적") });
    expect(describeCondition.mock.calls).toEqual([[[{ type: "jpg", data: jpg(1) }, { type: "jpg", data: jpg(2) }]]]);
    expect(files()).toBe(before);
    expect(await rows("SELECT id FROM products")).toEqual([]);
    expect(await used()).toEqual([{ feature: "LISTING" }]);
  });

  it("초안은 500자까지이고, 상태를 알 수 없으면 null이다", async () => {
    for (const [answer, expected] of [["가".repeat(500), "가".repeat(500)], ["가".repeat(501), "가".repeat(500)], ["  ", null]] as const) {
      describeCondition.mockResolvedValueOnce(answer);
      expect((await draft()).body.description).toBe(expected);
    }
    expect((await draft([jpg(4)])).body).toEqual({ description: null });
  });
});

describe("AI 등급 도우미 (FR-MK-21)", () => {
  beforeEach(() => agree());

  it("등급과 이유를 알려주고, 판단하지 못했거나 정해진 등급이 아니면 제안하지 않는다", async () => {
    const suggested = [];
    for (const answer of [0, 1, 2, 3, 4]) suggested.push((await grade([jpg(answer)])).body.suggestion);
    expect(suggested.map((found) => found?.grade)).toEqual(["BEST", "GOOD", "FAIR", "REJECT", undefined]);
    expect(suggested[1]).toEqual({ grade: "GOOD", reason: "모서리가 조금 닳았지만 필기는 보이지 않습니다." });
    expect(suggested[4]).toBeNull();
    judgeGrade.mockResolvedValueOnce({ grade: "PERFECT", reason: "완벽합니다." });
    expect((await grade()).body).toEqual({ suggestion: null });
  });

  it("관리자도 쓸 수 있다", async () => {
    const [, admin] = await join("관리자", "ADMIN");
    await agree("1.0", admin);
    expect((await grade([jpg(0)], admin)).body.suggestion.grade).toBe("BEST");
  });
});

describe("사진과 사용 횟수 (FR-ES-09)", () => {
  beforeEach(() => agree());

  it("사진은 1장부터 5장까지이고, 사진이 아닌 파일은 보내지 않는다. 횟수에도 넣지 않는다", async () => {
    expect((await grade([])).body.code).toBe("IMAGE_REQUIRED");
    expect((await grade(Array(6).fill(jpg(1)))).body.code).toBe("INVALID_IMAGE");
    expect((await grade([jpg(1), Buffer.from("사진이 아닌 글")])).body.code).toBe("INVALID_IMAGE");
    expect(judgeGrade).not.toHaveBeenCalled();
    expect(await used()).toEqual([]);
    expect((await grade(Array(5).fill(jpg(1)))).status).toBe(200);
  });

  it("모든 AI 기능을 합쳐 하루 20번까지이다", async () => {
    await use(19, new Date());
    expect((await draft()).status).toBe(200);
    for (const res of [await draft(), await grade()]) expect([res.status, res.body.code]).toEqual([429, "AI_LIMIT_EXCEEDED"]);
    expect(await used()).toHaveLength(20);
  });

  it("한국 시각 0시부터 다시 센다", async () => {
    const midnight = new Date(`${koreanDate(new Date())}T00:00:00+09:00`);
    await use(20, new Date(midnight.getTime() - 1000));
    expect((await draft()).status).toBe(200);
    await use(19, midnight);
    expect((await draft()).status).toBe(429);
  });

  it("동시에 눌러도 횟수를 넘지 않는다", async () => {
    await use(18, new Date());
    const statuses = (await Promise.all([draft(), grade(), draft(), grade()])).map((res) => res.status).sort();
    expect(statuses).toEqual([200, 200, 429, 429]);
  });

  it("AI가 답하지 못하면 503을 돌려주고 횟수를 되돌린다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const res of [await draft([jpg(1, "AI-FAIL")]), await grade([jpg(1, "AI-FAIL")])]) {
      expect([res.status, res.body.code]).toEqual([503, "EXTERNAL_API_FAILED"]);
    }
    expect(await used()).toEqual([]);
    log.mockRestore();
  });

  it("비회원은 쓸 수 없다", async () => {
    for (const res of [await draft([], ""), await grade([], ""), await agree("1.0", "")]) expect(res.status).toBe(401);
  });
});
