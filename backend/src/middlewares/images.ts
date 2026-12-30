import type { Request, RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { IMAGE_NAME, uploadFolder } from "../uploads.ts";
import { AppError } from "./error.ts";

// 반품과 리뷰에 올릴 수 있는 사진 수
export const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export const tooManyImages = (max: number) =>
  new AppError(400, "INVALID_IMAGE", `사진은 ${max}장까지 올릴 수 있습니다.`);

// 사진과 글을 함께 받는 주소에 넣는다. 로그인 확인 뒤에 둔다. 사진은 images라는 이름으로 받는다.
export function receiveImages(max = MAX_IMAGES): RequestHandler {
  // 형식을 확인한 뒤 저장하도록 먼저 메모리에만 둔다.
  // 수정할 때는 남길 사진의 주소도 글로 오므로, 받을 글의 개수에 사진 수를 더한다.
  const receive = multer({
    storage: multer.memoryStorage(),
    limits: { files: max, fileSize: MAX_IMAGE_BYTES, fields: 10 + max, fieldSize: 10 * 1024 },
  }).array("images");
  return (req, res, next) => {
    receive(req, res, (error: unknown) => {
      if (!error) {
        // 브라우저는 사진과 함께 보내는 글의 줄바꿈을 두 글자(\r\n)로 바꾼다. 글자 수가 늘지 않게 되돌린다.
        for (const [name, value] of Object.entries(req.body ?? {})) {
          if (typeof value === "string") req.body[name] = value.replaceAll("\r\n", "\n");
        }
        return next();
      }
      const code = error instanceof multer.MulterError ? error.code : "";
      if (code === "LIMIT_FILE_COUNT") return next(tooManyImages(max));
      const message =
        code === "LIMIT_FILE_SIZE" ? "사진은 한 장에 4MB까지 올릴 수 있습니다." : "사진과 입력 값을 확인해 주세요.";
      next(new AppError(400, "INVALID_IMAGE", message));
    });
  };
}

export const readImages = (req: Request) => ((req.files ?? []) as Express.Multer.File[]).map((file) => file.buffer);

// 수정할 때 남길 사진의 주소. 같은 이름의 값을 하나만 보내면 배열이 아니라 글자로 온다.
export const keepImageUrls = z.preprocess(
  (value) => [...new Set([value ?? []].flat())],
  z.array(z.string("남길 사진을 확인해 주세요."), "남길 사진을 확인해 주세요."),
);

// 저장한 사진을 보내 준다. 서버가 만든 이름이 아니면 찾지 않는다.
export const sendImage =
  (folder: string, cacheControl: string): RequestHandler =>
  (req, res, next) => {
    const missing = new AppError(404, "IMAGE_NOT_FOUND", "사진을 찾을 수 없습니다.");
    const name = String(req.params.name);
    if (!IMAGE_NAME.test(name)) throw missing;
    res.set({ "X-Content-Type-Options": "nosniff", "Cache-Control": cacheControl });
    res.sendFile(name, { root: uploadFolder(folder), cacheControl: false }, (error) => {
      if (error && !res.headersSent) next(missing);
    });
  };
