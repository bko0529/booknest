// 사진 파일에는 찍은 곳의 위치, 찍은 시각, 휴대폰 기종이 숨어 있을 수 있다.
// 그림을 그리는 데 필요한 부분만 남기고 나머지를 지운다. 그림은 다시 압축하지 않으므로 화질이 그대로이다.
export type ImageType = "jpg" | "png" | "webp";

// 파일의 구조를 읽을 수 없으면 null이다. 지웠는지 알 수 없으므로 받지 않는다.
export function cleanImage(type: ImageType, data: Buffer): Buffer | null {
  try {
    return { jpg: cleanJpg, png: cleanPng, webp: cleanWebp }[type](data);
  } catch (error) {
    // 파일이 중간에 끊기면 Buffer가 범위를 벗어났다고 알린다.
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function slice(data: Buffer, start: number, end: number): Buffer {
  if (end > data.length) throw new RangeError("파일이 중간에 끊겼습니다.");
  return data.subarray(start, end);
}

// ---------- JPG: [FF 종류][길이 2바이트][내용]이 이어지고, FF D9로 끝난다 ----------

const EOI = 0xd9; // 끝
const SOS = 0xda; // 뒤에 그림 내용이 온다
const APP0 = 0xe0;
const APP15 = 0xef;
const COMMENT = 0xfe;

function cleanJpg(data: Buffer): Buffer {
  const kept = [data.subarray(0, 2)];
  let at = 2;
  for (;;) {
    if (data.readUInt8(at) !== 0xff) throw new RangeError("JPG의 구조가 아닙니다.");
    const kind = data.readUInt8(at + 1);
    // 종류 앞에는 FF를 여러 번 써도 된다.
    if (kind === 0xff) {
      at += 1;
      continue;
    }
    // 끝 표시 뒤에는 아무것도 남기지 않는다. 휴대폰이 덧붙인 작은 사진이나 영상에도 위치가 있을 수 있다.
    if (kind === EOI) return Buffer.concat([...kept, data.subarray(at, at + 2)]);
    const end = at + 2 + data.readUInt16BE(at + 2);
    const segment = slice(data, at, end);
    const rotated = kind === APP0 + 1 ? orientationOf(segment.subarray(4)) : null;
    if (keepsJpgSegment(kind, segment.subarray(4))) kept.push(segment);
    // 돌려서 찍은 사진이 눕지 않게 방향만 다시 적는다.
    else if (rotated !== null) kept.push(orientationSegment(rotated));
    at = end;
    if (kind !== SOS) continue;
    const next = endOfScan(data, at);
    kept.push(data.subarray(at, next));
    // 끝 표시가 없는 사진도 화면에는 나오므로 받는다.
    if (next === data.length) return Buffer.concat(kept);
    at = next;
  }
}

// 색을 맞추는 정보(APP0 JFIF, APP2 색 프로필, APP14 Adobe)와 그림 정보만 남긴다.
function keepsJpgSegment(kind: number, body: Buffer): boolean {
  if (kind === COMMENT) return false;
  if (kind < APP0 || kind > APP15) return true;
  const startsWith = (name: string) => body.toString("latin1", 0, name.length) === name;
  return (
    (kind === APP0 && startsWith("JFIF\0")) ||
    (kind === APP0 + 2 && startsWith("ICC_PROFILE\0")) ||
    (kind === APP0 + 14 && startsWith("Adobe"))
  );
}

// 그림 내용 안의 FF 뒤에는 00이나 D0~D7이 온다. 다른 값이 나오면 다음 부분이 시작된 것이다.
function endOfScan(data: Buffer, start: number): number {
  for (let at = data.indexOf(0xff, start); at !== -1 && at + 1 < data.length; at = data.indexOf(0xff, at + 1)) {
    const next = data[at + 1]!;
    if (next !== 0x00 && next !== 0xff && (next < 0xd0 || next > 0xd7)) return at;
  }
  return data.length;
}

const ORIENTATION = 0x0112;

// Exif에 적힌 사진 방향(2~8). 돌리지 않은 사진이거나 읽을 수 없으면 null
function orientationOf(body: Buffer): number | null {
  if (body.toString("latin1", 0, 6) !== "Exif\0\0") return null;
  const tiff = body.subarray(6);
  const little = tiff.toString("latin1", 0, 2) === "II";
  const read16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  try {
    const first = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < read16(first); i++) {
      const entry = first + 2 + i * 12;
      if (read16(entry) !== ORIENTATION) continue;
      const value = read16(entry + 8);
      return value >= 2 && value <= 8 ? value : null;
    }
  } catch {
    // 방향을 읽지 못해도 사진은 쓸 수 있다.
  }
  return null;
}

// 방향 한 가지만 적은 Exif
function orientationSegment(value: number): Buffer {
  return Buffer.from([
    0xff, 0xe1, 0x00, 0x22, // 종류, 길이 34
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // Exif
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // 큰 자리부터 읽는 TIFF
    0x00, 0x01, // 항목 1개
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, value, 0x00, 0x00, // 방향
    0x00, 0x00, 0x00, 0x00, // 다음 목록 없음
  ]);
}

// ---------- PNG: [길이 4바이트][종류 4글자][내용][검사 값 4바이트]가 이어지고, IEND로 끝난다 ----------

// 꼭 필요한 부분은 종류가 대문자로 시작한다. 나머지는 투명도, 색, 움직임만 남긴다.
const PNG_EXTRAS = ["tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"];

function cleanPng(data: Buffer): Buffer {
  const kept = [data.subarray(0, 8)];
  for (let at = 8; ; ) {
    const end = at + 12 + data.readUInt32BE(at);
    const chunk = slice(data, at, end);
    const name = chunk.toString("latin1", 4, 8);
    if (/^[A-Z]/.test(name) || PNG_EXTRAS.includes(name)) kept.push(chunk);
    if (name === "IEND") return Buffer.concat(kept);
    at = end;
  }
}

// ---------- WebP: RIFF [전체 길이] WEBP 뒤에 [종류 4글자][길이 4바이트][내용]이 이어진다 ----------

const WEBP_CHUNKS = ["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"];
const EXIF_AND_XMP = 0x0c; // VP8X에서 Exif와 XMP가 있다고 알리는 자리

function cleanWebp(data: Buffer): Buffer {
  const total = 8 + data.readUInt32LE(4);
  const file = slice(data, 0, total);
  const kept: Buffer[] = [];
  for (let at = 12; at < total; ) {
    const size = file.readUInt32LE(at + 4);
    // 내용의 길이가 홀수이면 빈 바이트를 하나 붙인다.
    const end = at + 8 + size + (size % 2);
    const chunk = slice(file, at, end);
    const name = chunk.toString("latin1", 0, 4);
    if (WEBP_CHUNKS.includes(name)) {
      if (name !== "VP8X") kept.push(chunk);
      else {
        const flags = Buffer.from(chunk);
        flags.writeUInt8(flags.readUInt8(8) & ~EXIF_AND_XMP, 8);
        kept.push(flags);
      }
    }
    at = end;
  }
  if (kept.length === 0) throw new RangeError("그림이 없습니다.");
  const cleaned = Buffer.concat([file.subarray(0, 12), ...kept]);
  cleaned.writeUInt32LE(cleaned.length - 8, 4);
  return cleaned;
}
