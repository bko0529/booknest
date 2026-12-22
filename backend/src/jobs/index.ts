import cron from "node-cron";
import { deleteExpiredSessions } from "../modules/users/auth.repository.ts";
import { deleteExpiredVerifications } from "../modules/users/identity.repository.ts";

// 예약 작업이 실패해도 서버는 계속 켜 둔다. 다음 시각에 다시 실행된다.
function run(name: string, work: () => Promise<unknown>) {
  return async () => {
    try {
      await work();
    } catch (error) {
      console.error(`예약 작업 실패: ${name}`, error);
    }
  };
}

export function startJobs(): void {
  // 1시간마다: 만료된 본인인증 결과와 그 안의 개인정보 삭제 (FR-ES-01)
  cron.schedule("0 * * * *", run("본인인증 결과 삭제", deleteExpiredVerifications));
  // 매일 새벽 4시: 만료된 로그인 세션 삭제 (FR-UM-03)
  cron.schedule("0 4 * * *", run("만료된 세션 삭제", deleteExpiredSessions), { timezone: "Asia/Seoul" });
}
