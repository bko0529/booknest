import { notify } from "../notifications/notifications.service.ts";
import { findUsersToNotice, markDormant } from "./dormant.repository.ts";

// 이 제목으로 안내를 이미 보냈는지 찾으므로, 바꾸면 안내가 한 번 더 나갈 수 있다.
const NOTICE_TITLE = "휴면 회원 전환 안내";

// 예약 작업: 1년 동안 접속하지 않은 회원을 휴면으로 바꾸고, 30일 남은 회원에게 미리 알린다 (FR-UM-08).
export async function updateDormantUsers(): Promise<void> {
  await markDormant(NOTICE_TITLE);
  await notify(await findUsersToNotice(NOTICE_TITLE), {
    type: "ACCOUNT",
    title: NOTICE_TITLE,
    content: "오랫동안 접속하지 않아 30일 뒤에 휴면 회원으로 바뀝니다. 그 전에 로그인하면 바뀌지 않습니다.",
    linkPath: null,
  });
}
