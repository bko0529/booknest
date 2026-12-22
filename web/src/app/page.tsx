import { connection } from "next/server";
import { Suspense } from "react";
import { getHealth } from "@/lib/api";

async function ServerStatus() {
  await connection();
  const health = await getHealth();
  return health ? (
    <p className="text-green-700">서버 연결 성공 (테이블 {health.tables}개)</p>
  ) : (
    <p className="text-red-700">서버에 연결할 수 없습니다. backend가 켜져 있는지 확인해 주세요.</p>
  );
}

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-bold">북네스트</h1>
      <p className="mt-2 mb-8 text-neutral-600">새 책과 중고 책을 한곳에서</p>
      <Suspense fallback={<p>서버 확인 중...</p>}>
        <ServerStatus />
      </Suspense>
    </main>
  );
}
