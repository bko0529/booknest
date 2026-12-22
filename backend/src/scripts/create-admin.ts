// 관리자 계정을 만드는 명령: npm run create-admin
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { pool } from "../db.ts";
import { AppError } from "../middlewares/error.ts";
import { accountFields } from "../modules/users/account.schema.ts";
import { personFields } from "../modules/users/person.schema.ts";
import { createAdmin } from "../modules/users/users.service.ts";
import { validate } from "../validate.ts";

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });

async function ask(question: string, hide = false): Promise<string> {
  const reply = rl.question(question);
  // 질문은 보여주고, 그 뒤에 입력하는 글자만 숨긴다.
  hidden = hide;
  const answer = await reply;
  hidden = false;
  if (hide) process.stdout.write("\n");
  return answer;
}

try {
  const input = {
    email: await ask("이메일: "),
    password: await ask("비밀번호 (화면에 보이지 않습니다): ", true),
    nickname: await ask("닉네임: "),
    name: await ask("이름: "),
    birthDate: await ask("생년월일 (예: 2000-01-02): "),
    phone: await ask("전화번호: "),
  };
  const admin = validate(z.object({ ...accountFields, ...personFields }), input);
  await createAdmin(admin);
  console.log(`관리자 계정을 만들었습니다: ${admin.email}`);
} catch (error) {
  console.error(error instanceof AppError ? error.message : error);
  process.exitCode = 1;
} finally {
  rl.close();
  await pool.end();
}
