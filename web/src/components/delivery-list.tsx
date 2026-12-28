"use client";

import type { WaitingDelivery } from "@/lib/api";
import { useDone } from "@/lib/use-done";
import { type DeliveryApiPath, DeliveryCard } from "./delivery-card";

type Props = { deliveries: WaitingDelivery[]; carriers: string[]; apiPath: DeliveryApiPath };

// 발송한 주문은 목록에서 사라지므로 결과 안내는 목록 위에 보여준다.
export function DeliveryList({ deliveries, carriers, apiPath }: Props) {
  const [message, setMessage] = useDone();
  return (
    <>
      <p role="status" className="mb-4 text-sm text-green-700">
        {message}
      </p>
      <ol className="space-y-8">
        {deliveries.map((delivery) => (
          <DeliveryCard key={delivery.id} delivery={delivery} carriers={carriers} apiPath={apiPath} onDone={setMessage} />
        ))}
      </ol>
    </>
  );
}
