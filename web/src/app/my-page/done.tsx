import Link from "next/link";

// 변경을 마친 뒤 보여주는 안내
export function Done({ children }: { children: string }) {
  return (
    <div role="status">
      <p className="text-lg font-medium">{children}</p>
      <Link href="/my-page" className="mt-6 inline-block font-medium text-green-700 underline">
        마이페이지로
      </Link>
    </div>
  );
}
