import { describe, expect, it } from "vitest";
import { cleanImage } from "../src/clean-image.ts";
import { jpg, makePng, makeWebp, png, pngChunk, webp, webpChunk } from "./photos.ts";

const SECRET = "GPS 37.5665 126.9780";
const bytes = (...values: number[]) => Buffer.from(values);

// ---------- JPG ----------

const START = bytes(0xff, 0xd8);
const END = bytes(0xff, 0xd9);
const segment = (kind: number, body: Buffer | string) => {
  const data = Buffer.from(body as string);
  const head = bytes(0xff, kind, 0, 0);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
};
const table = segment(0xdb, Buffer.alloc(65, 3));
const scan = Buffer.concat([segment(0xda, Buffer.alloc(10, 2)), bytes(1, 0xff, 0x00, 2, 0xff, 0xd0, 3)]);

// 방향과 위치가 함께 적힌 Exif
function exif(orientation: number, little: boolean): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 24 + 4);
  const w16 = (value: number, at: number) => (little ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at));
  const w32 = (value: number, at: number) => (little ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at));
  tiff.write(little ? "II" : "MM");
  w16(42, 2);
  w32(8, 4);
  w16(2, 8);
  // 첫 번째 항목은 휴대폰 회사, 두 번째 항목은 방향
  w16(0x010f, 10);
  w16(0x0112, 22);
  w16(3, 24);
  w32(1, 26);
  w16(orientation, 30);
  return segment(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff, Buffer.from(SECRET)]));
}

describe("JPG", () => {
  it("위치, 설명, 덧붙인 파일을 지우고 그림과 색 정보는 그대로 둔다", () => {
    const jfif = segment(0xe0, "JFIF\0\x01\x01");
    const color = segment(0xe2, "ICC_PROFILE\0색");
    const adobe = segment(0xee, "Adobe\0d");
    const photo = Buffer.concat([
      START,
      jfif,
      exif(1, true),
      segment(0xe1, `http://ns.adobe.com/xap/1.0/\0${SECRET}`),
      color,
      segment(0xe2, `MPF\0${SECRET}`),
      segment(0xed, `Photoshop 3.0\0${SECRET}`),
      adobe,
      segment(0xfe, SECRET),
      table,
      scan,
      table,
      scan,
      END,
      Buffer.from(SECRET),
    ]);
    expect(cleanImage("jpg", photo)).toEqual(Buffer.concat([START, jfif, color, adobe, table, scan, table, scan, END]));
  });

  it.each([true, false])("돌려서 찍은 사진은 방향만 남긴다 (작은 자리부터: %s)", (little) => {
    const cleaned = cleanImage("jpg", Buffer.concat([START, exif(6, little), table, scan, END]))!;
    expect(cleaned.includes(SECRET)).toBe(false);
    // 다시 지워도 방향이 남는다.
    expect(cleanImage("jpg", cleaned)).toEqual(cleaned);
    const at = cleaned.indexOf("Exif");
    expect(cleaned.readUInt16BE(at - 2)).toBe(cleaned.indexOf(table) - (at - 2));
    expect(cleaned.readUInt16BE(at + 6 + 8 + 2 + 8)).toBe(6);
    expect(cleaned.subarray(cleaned.indexOf(table))).toEqual(Buffer.concat([table, scan, END]));
  });

  it("망가진 Exif는 지우고, 끝 표시가 없는 사진도 받는다", () => {
    const photo = Buffer.concat([START, segment(0xe1, "Exif\0\0MM"), table, scan]);
    expect(cleanImage("jpg", photo)).toEqual(Buffer.concat([START, table, scan]));
  });
});

// ---------- PNG, WebP ----------

describe("PNG", () => {
  it("글과 Exif, 덧붙인 파일을 지우고 그림과 색 정보는 그대로 둔다", () => {
    const [head, gamma, data, end] = [
      pngChunk("IHDR", Buffer.alloc(13, 1)),
      pngChunk("gAMA", Buffer.alloc(4, 1)),
      pngChunk("IDAT", Buffer.alloc(9, 1)),
      pngChunk("IEND"),
    ];
    const secrets = ["eXIf", "tEXt", "iTXt", "zTXt", "tIME", "caBX"].map((name) => pngChunk(name, Buffer.from(SECRET)));
    const photo = Buffer.concat([makePng(head, gamma, ...secrets, data, end), Buffer.from(SECRET)]);
    expect(cleanImage("png", photo)).toEqual(makePng(head, gamma, data, end));
  });
});

describe("WebP", () => {
  it("Exif와 XMP를 지우고, 있다는 표시와 전체 길이도 고친다", () => {
    const canvas = (flags: number) => webpChunk("VP8X", Buffer.concat([bytes(flags), Buffer.alloc(9)]));
    const image = webpChunk("VP8 ", Buffer.alloc(7, 1));
    const photo = makeWebp(
      canvas(0b00111100),
      image,
      webpChunk("EXIF", Buffer.from(SECRET)),
      webpChunk("XMP ", Buffer.from(SECRET)),
    );
    const cleaned = cleanImage("webp", Buffer.concat([photo, Buffer.from(SECRET)]));
    expect(cleaned).toEqual(makeWebp(canvas(0b00110000), image));
  });
});

it("숨은 정보가 없는 사진은 그대로 둔다", () => {
  expect([cleanImage("jpg", jpg), cleanImage("png", png), cleanImage("webp", webp)]).toEqual([jpg, png, webp]);
});

it("구조를 읽을 수 없는 파일은 받지 않는다", () => {
  expect(cleanImage("jpg", Buffer.concat([START, Buffer.alloc(20, 1)]))).toBeNull();
  expect(cleanImage("jpg", Buffer.concat([START, exif(1, true)]).subarray(0, 30))).toBeNull();
  expect(cleanImage("png", png.subarray(0, png.length - 5))).toBeNull();
  expect(cleanImage("webp", webp.subarray(0, webp.length - 5))).toBeNull();
  expect(cleanImage("webp", makeWebp(webpChunk("EXIF", Buffer.from(SECRET))))).toBeNull();
});
