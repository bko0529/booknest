import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

// 내 컴퓨터에서는 .env의 접속 정보를, GitHub Actions에서는 이미 있는 환경 변수를 쓴다.
if (existsSync(".env")) process.loadEnvFile(".env");
// 테스트는 데이터를 지우므로 항상 개발용과 다른 DB를 쓴다.
process.env.DB_NAME = "booknest_test";
const UPLOAD_DIR = path.join(tmpdir(), "booknest-test-uploads");

export default defineConfig({
  test: {
    env: { DB_NAME: "booknest_test", UPLOAD_DIR },
    globalSetup: "./tests/global-setup.ts",
    // 모든 테스트 파일이 DB 하나를 같이 쓰므로 한 파일씩 실행한다.
    fileParallelism: false,
  },
});
