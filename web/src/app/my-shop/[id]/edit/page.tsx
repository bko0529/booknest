import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getMyProduct } from "@/lib/api";
import { ProductForm } from "../../product-form";

export const metadata: Metadata = { title: "판매 상품 수정 | 북네스트" };

type Props = PageProps<"/my-shop/[id]/edit">;

export default function EditProductPage({ params }: Props) {
  return (
    <main className="mx-auto max-w-lg px-6 py-12">
      <h1 className="mb-8 text-2xl font-bold">판매 상품 수정</h1>
      <Suspense fallback={<p className="text-neutral-600">불러오는 중...</p>}>
        <Edit params={params} />
      </Suspense>
    </main>
  );
}

async function Edit({ params }: { params: Props["params"] }) {
  const { id } = await params;
  const product = await getMyProduct(id, `/my-shop/${id}/edit`);
  if (!product) notFound();
  if ("reason" in product) {
    return (
      <>
        <p className="break-keep">{product.reason}</p>
        <Link href="/my-shop" className="mt-6 inline-block text-green-700 underline">
          내 상점으로 돌아가기
        </Link>
      </>
    );
  }
  return (
    <>
      <p className="mb-8 font-medium break-words">{product.title}</p>
      {/* 저장한 내용이 바뀌면 폼을 새로 만들어, 이미 올린 사진이 입력칸에 다시 남지 않게 한다. */}
      <ProductForm key={JSON.stringify(product)} listPrice={product.listPrice} target={{ product }} />
    </>
  );
}
