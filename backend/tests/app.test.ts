import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { countTables } from "../src/modules/health/health.repository.ts";

vi.mock("../src/modules/health/health.repository.ts", () => ({ countTables: vi.fn() }));

const { app } = await import("../src/app.ts");

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("서버 기본 동작", () => {
  it("DB가 연결되면 테이블 개수를 돌려준다", async () => {
    vi.mocked(countTables).mockResolvedValue(21);
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", tables: 21 });
  });

  it("DB에 연결하지 못하면 503을 돌려주고 원인은 숨긴다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(countTables).mockRejectedValue(new Error("connect ECONNREFUSED 127.0.0.1"));
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("DB_UNAVAILABLE");
    expect(JSON.stringify(res.body)).not.toContain("ECONNREFUSED");
  });

  it("없는 주소는 404를 돌려준다", async () => {
    const res = await request(app).get("/api/none");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
  });

  it("잘못된 JSON은 400을 돌려준다", async () => {
    const res = await request(app).post("/api/health").set("Content-Type", "application/json").send("{잘못");
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BAD_REQUEST");
  });
});
