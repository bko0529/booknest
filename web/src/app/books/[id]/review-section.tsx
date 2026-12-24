"use client";

import { type ReactNode, useEffect, useRef } from "react";

const ID = "reviews";

// 도서 정보는 화면을 옮긴 뒤에 도착해서 #reviews 주소로 와도 이 자리로 내려오지 않는다. 나타났을 때 직접 내려온다.
export function ReviewSection({ children }: { children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === `#${ID}`) section.current?.scrollIntoView();
  }, []);
  return (
    <section ref={section} id={ID} className="mt-12 scroll-mt-6">
      <h2 className="mb-4 text-xl font-bold">리뷰</h2>
      {children}
    </section>
  );
}
