import type { Metadata } from "next";
import { Suspense } from "react";
import { getAddresses } from "@/lib/api";
import { AddressBook } from "./address-book";

export const metadata: Metadata = { title: "배송지 관리 | 북네스트" };

export default function AddressesPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">배송지 관리</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Addresses />
      </Suspense>
    </main>
  );
}

async function Addresses() {
  return <AddressBook addresses={await getAddresses("/my-page/addresses")} />;
}
