import { Router } from "express";
import { AppError } from "../../middlewares/error.ts";
import { countTables } from "./health.repository.ts";

export const healthRouter = Router();

// 서버와 DB가 살아 있는지 확인한다. 웹과 앱의 첫 화면에서 쓴다.
healthRouter.get("/", async (_req, res) => {
  try {
    res.json({ status: "ok", tables: await countTables() });
  } catch (error) {
    console.error(error);
    throw new AppError(503, "DB_UNAVAILABLE", "데이터베이스에 연결할 수 없습니다.");
  }
});
