import Link from "next/link";

const menu = [
  { href: "/admin/sales", label: "판매 현황" },
  { href: "/admin/books", label: "도서 목록" },
  { href: "/admin/books/new", label: "도서 등록" },
  { href: "/admin/deliveries", label: "발송 관리" },
  { href: "/admin/claims", label: "주문 클레임" },
  { href: "/admin/disputes", label: "분쟁 관리" },
  { href: "/admin/product-reports", label: "판매 글 신고" },
  { href: "/admin/buybacks", label: "매입 검수" },
  { href: "/admin/buyback-products", label: "직매입 상품 등록" },
  { href: "/admin/buyback-prices", label: "매입가 설정" },
  { href: "/admin/inquiries", label: "문의 관리" },
  { href: "/admin/faqs", label: "자주 묻는 질문" },
];

// 권한은 화면마다 requireAdmin()으로 확인한다.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <nav aria-label="관리자 메뉴" className="border-b border-neutral-200 bg-neutral-50">
        <ul className="mx-auto flex max-w-3xl flex-wrap gap-x-6 gap-y-2 px-6 py-3 text-sm font-medium">
          {menu.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className="hover:underline">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </>
  );
}
