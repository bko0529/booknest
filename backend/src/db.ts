import mysql from "mysql2/promise";
import { config } from "./config.ts";

const isLocal = ["localhost", "127.0.0.1", "::1"].includes(config.DB_HOST);

// 연결을 여러 개 만들어 두고 요청마다 빌려 쓴다.
export const pool = mysql.createPool({
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  database: config.DB_NAME,
  connectionLimit: 10,
  // 내 컴퓨터 안의 DB는 암호화 없이 연결하고, 외부 DB는 반드시 암호화(TLS)해서 연결한다.
  ...(isLocal ? { allowPublicKeyRetrieval: true } : { ssl: {} }),
});
