import type { ErrorRequestHandler, RequestHandler } from "express";

// 사용자에게 보여줄 오류. 예: throw new AppError(409, "OUT_OF_STOCK", "재고가 부족합니다.")
export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "요청한 주소를 찾을 수 없습니다."));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  // express.json()이 만든 오류: 잘못된 JSON, 너무 큰 요청
  if (error?.expose === true && error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ code: "BAD_REQUEST", message: "요청 형식이 올바르지 않습니다." });
    return;
  }
  console.error(error);
  res.status(500).json({ code: "INTERNAL_ERROR", message: "서버에 문제가 생겼습니다. 잠시 후 다시 시도해 주세요." });
};
