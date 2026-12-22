import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

// 테스트를 시작할 때마다 테스트용 DB를 새로 만든다.
export default async function setup() {
  const original = await readFile(new URL("../../db/booknest_schema.sql", import.meta.url), "utf8");
  const schema = original.replace(/^(DROP DATABASE IF EXISTS|CREATE DATABASE|USE) booknest\b/gm, "$1 booknest_test");
  // 이름을 바꾸지 못했으면 개발용 DB가 지워질 수 있으므로 멈춘다.
  if (schema.match(/^(DROP DATABASE IF EXISTS|CREATE DATABASE|USE) booknest_test\b/gm)?.length !== 3) {
    throw new Error("테스트용 DB 이름으로 바꾸지 못했습니다. db/booknest_schema.sql의 앞부분을 확인하세요.");
  }
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    allowPublicKeyRetrieval: true,
    multipleStatements: true,
  });
  try {
    await conn.query(schema);
  } finally {
    await conn.end();
  }
}
