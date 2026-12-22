import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "./error.ts";

export const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

// 사진을 images라는 이름으로 받는다. 형식을 확인한 뒤 저장하도록 먼저 메모리에만 둔다.
const receive = multer({
  storage: multer.memoryStorage(),
  limits: { files: MAX_IMAGES, fileSize: MAX_IMAGE_BYTES, fields: 10, fieldSize: 10 * 1024 },
}).array("images");

const messages: Record<string, string> = {
  LIMIT_FILE_SIZE: "사진은 한 장에 4MB까지 올릴 수 있습니다.",
  LIMIT_FILE_COUNT: `사진은 ${MAX_IMAGES}장까지 올릴 수 있습니다.`,
};

// 사진과 글을 함께 받는 주소에 넣는다. 로그인 확인 뒤에 둔다.
export const receiveImages: RequestHandler = (req, res, next) => {
  receive(req, res, (error: unknown) => {
    if (!error) return next();
    const code = error instanceof multer.MulterError ? error.code : "";
    next(new AppError(400, "INVALID_IMAGE", messages[code] ?? "사진과 입력 값을 확인해 주세요."));
  });
};
