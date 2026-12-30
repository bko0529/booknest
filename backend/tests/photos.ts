// 사진 구조만 맞춘 작은 파일. 화면에 그릴 수 있는 그림은 아니다.

// 전체 크기가 size인 JPG. 그림 내용 자리에 text를 넣을 수 있다.
export function makeJpg(size: number, text = ""): Buffer {
  const data = Buffer.alloc(size, 1);
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]).copy(data);
  data.write(text, 6);
  Buffer.from([0xff, 0xd9]).copy(data, size - 2);
  return data;
}

// 검사 값은 서버가 확인하지 않으므로 0으로 둔다.
export function pngChunk(name: string, body = Buffer.alloc(0)): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length);
  return Buffer.concat([size, Buffer.from(name), body, Buffer.alloc(4)]);
}
export const makePng = (...chunks: Buffer[]) =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);

export function webpChunk(name: string, body: Buffer): Buffer {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from(name), size, body, Buffer.alloc(body.length % 2)]);
}
export function makeWebp(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from("RIFF"), size, body]);
}

export const jpg = makeJpg(104);
export const png = makePng(pngChunk("IHDR", Buffer.alloc(13, 1)), pngChunk("IDAT", Buffer.alloc(20, 1)), pngChunk("IEND"));
export const webp = makeWebp(webpChunk("VP8 ", Buffer.alloc(20, 1)));
