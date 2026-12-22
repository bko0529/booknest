import type { RowDataPacket } from "mysql2";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.ts";
import { pool } from "../src/db.ts";
import { defineExternal } from "../src/external/external.ts";

const failed = { status: 503, code: "EXTERNAL_API_FAILED" };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(() => pool.end());

describe("외부 API 공통 틀 (FR-ES-08)", () => {
  it("받은 값을 그대로 넘기고 결과를 그대로 돌려준다", async () => {
    const add = defineExternal("덧셈", async (_signal, a: number, b: number) => a + b);
    expect(await add(1, 2)).toBe(3);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("호출에 실패하면 503 오류로 바꾸고 원인을 기록한다", async () => {
    const cause = new Error("연결 끊김");
    const call = defineExternal("배송사", async () => {
      throw cause;
    });
    await expect(call()).rejects.toMatchObject({
      ...failed,
      message: "배송사 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("배송사"), cause);
  });

  it("제한 시간 안에 답이 없으면 요청을 끊고 503 오류로 바꾼다", async () => {
    let received: AbortSignal | undefined;
    const call = defineExternal(
      "결제",
      (signal) => {
        received = signal;
        return new Promise<never>(() => {});
      },
      20,
    );
    await expect(call()).rejects.toMatchObject(failed);
    expect(received?.aborted).toBe(true);
  });

  it("제한 시간 안에 답하면 요청을 끊지 않는다", async () => {
    let received: AbortSignal | undefined;
    const call = defineExternal(
      "결제",
      async (signal) => {
        received = signal;
        return "성공";
      },
      20,
    );
    expect(await call()).toBe("성공");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(received?.aborted).toBe(false);
  });
});

describe("본인인증 API 연결 실패", () => {
  it("503으로 답하고 인증 결과를 저장하지 않는다", async () => {
    await pool.query("DELETE FROM identity_verifications");
    const res = await request(app)
      .post("/api/identity-verifications")
      .send({ purpose: "SIGNUP", name: "김독서", birthDate: "2000-01-02", phone: "010-1234-9999" });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      code: "EXTERNAL_API_FAILED",
      message: "본인인증 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    });
    const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM identity_verifications");
    expect(rows).toHaveLength(0);
  });
});
