"use client";

import { useState } from "react";
import { won } from "@/components/book-card";
import { BookCover } from "@/components/book-cover";
import { BundleDiscountNote } from "@/components/bundle-discount-note";
import type { Address, OrderPreview } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";
import { type Delivery, DeliverySection, fillDelivery } from "./delivery-section";
import { PaymentSection } from "./payment-section";
import { PointSection } from "./point-section";

type Props = { items: string; path: string; initialPreview: OrderPreview; initialAddresses: Address[] };

export function CheckoutView({ items, path, initialPreview, initialAddresses }: Props) {
  const [preview, setPreview] = useState(initialPreview);
  // 기본 배송지가 없으면 회원이 직접 고른다.
  const [delivery, setDelivery] = useState<Delivery>({
    ...fillDelivery(initialAddresses.find((address) => address.isDefault)),
    deliveryMessage: "",
  });
  const amounts = [
    ["상품 금액", won(preview.itemsAmount)],
    ["묶음 할인", preview.discountAmount > 0 ? `-${won(preview.discountAmount)}` : won(0)],
    ["배송비", won(preview.shippingFee)],
    ["적립금 사용", preview.pointUsed > 0 ? `-${won(preview.pointUsed)}` : won(0)],
  ];

  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-3 text-lg font-bold">주문 상품</h2>
        <div className="space-y-6 text-sm">
          {preview.groups.map((group) => (
            <div key={group.sellerId ?? "booknest"}>
              <h3 className="mb-2 font-medium break-words">
                {group.sellerId === null ? "북네스트 배송" : `${group.sellerNickname}님 배송`} (배송비{" "}
                {won(group.shippingFee)})
              </h3>
              <ul className="divide-y divide-neutral-200 border-y border-neutral-200">
                {group.items.map((item) => (
                  <li key={item.productId} className="flex gap-3 py-3">
                    <div className="w-16 shrink-0">
                      <BookCover url={item.coverUrl} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{item.title}</p>
                      <p className="text-neutral-600">
                        {productTypes[item.type]}
                        {item.grade && ` · 등급 ${grades[item.grade]}`} · {item.quantity}개
                      </p>
                      {item.offered && <p className="text-green-700">수락된 가격 제안으로 삽니다.</p>}
                    </div>
                    <p className="shrink-0 font-bold">{won(item.price * item.quantity)}</p>
                  </li>
                ))}
              </ul>
              {group.bundleDiscount !== null && (
                <div className="mt-2">
                  {group.discountAmount > 0 ? (
                    <p className="font-medium text-green-700">2권 이상 묶음 할인 -{won(group.discountAmount)}</p>
                  ) : (
                    <BundleDiscountNote amount={group.bundleDiscount} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <DeliverySection
        path={path}
        initialAddresses={initialAddresses}
        delivery={delivery}
        onChange={(changes) => setDelivery((before) => ({ ...before, ...changes }))}
      />
      <PointSection items={items} path={path} preview={preview} onChange={setPreview} />

      <section className="rounded-md bg-neutral-100 p-5">
        <h2 className="mb-3 text-lg font-bold">결제 금액</h2>
        <dl className="grid grid-cols-2 gap-y-2 text-sm">
          {amounts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="text-right">{value}</dd>
            </div>
          ))}
          <dt className="text-base font-bold">최종 결제 금액</dt>
          <dd className="text-right text-base font-bold">{won(preview.payAmount)}</dd>
        </dl>
        <PaymentSection path={path} preview={preview} delivery={delivery} />
      </section>
    </div>
  );
}
