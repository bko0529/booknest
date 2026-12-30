import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanImage, type ImageType } from "./clean-image.ts";
import { config } from "./config.ts";
import { AppError } from "./middlewares/error.ts";

// 사진을 서버 폴더에 저장한다. 회원이 보낸 파일 이름은 쓰지 않고 새 이름을 만든다.
const root = path.resolve(config.UPLOAD_DIR);
export const IMAGE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;
export const uploadFolder = (folder: string) => path.join(root, folder);

// 파일 이름은 바꿔서 보낼 수 있으므로, 파일의 맨 앞 내용으로 형식을 확인한다.
function imageType(data: Buffer): ImageType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

// 형식을 확인하고 위치 같은 숨은 정보를 지운다. 사진을 저장하거나 AI API에 보내기 전에 부른다.
export function checkImage(data: Buffer): { type: ImageType; data: Buffer } {
  const type = imageType(data);
  if (!type) throw new AppError(400, "INVALID_IMAGE", "사진은 JPG, PNG, WebP 파일만 올릴 수 있습니다.");
  const cleaned = cleanImage(type, data);
  if (!cleaned) throw new AppError(400, "INVALID_IMAGE", "사진 파일이 망가져 읽을 수 없습니다. 다른 사진을 올려 주세요.");
  return { type, data: cleaned };
}

// 저장한 파일 이름을 돌려준다. 사진이 아닌 파일이 하나라도 있으면 아무것도 저장하지 않는다.
export async function saveImages(folder: string, images: Buffer[]): Promise<string[]> {
  const files = images.map((image) => {
    const { type, data } = checkImage(image);
    return { name: `${randomUUID()}.${type}`, data };
  });
  if (files.length === 0) return [];
  await mkdir(uploadFolder(folder), { recursive: true });
  const names = files.map(({ name }) => name);
  try {
    for (const { name, data } of files) await writeFile(path.join(uploadFolder(folder), name), data);
  } catch (error) {
    await removeImages(folder, names);
    throw error;
  }
  return names;
}

// 사진만 남지 않게, 원래 처리를 저장하지 못했을 때 지운다.
export async function removeImages(folder: string, names: string[]): Promise<void> {
  for (const name of names) {
    await rm(path.join(uploadFolder(folder), name), { force: true }).catch((error) => {
      console.error(`지우지 못한 사진: ${name}`, error);
    });
  }
}
