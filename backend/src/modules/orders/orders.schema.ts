import { z } from "zod";
import { MAX_STOCK } from "../books/books.schema.ts";

const MAX_LINES = 100;
const itemsError = "구매할 상품을 확인해 주세요.";

// 살 상품의 번호와 수량. 같은 상품을 두 번 적을 수 없다.
export const orderLines = z
  .array(
    z.object(
      {
        productId: z.int(itemsError).positive(itemsError),
        quantity: z.int(itemsError).min(1, itemsError).max(MAX_STOCK, itemsError),
      },
      itemsError,
    ),
    itemsError,
  )
  .min(1, itemsError)
  .max(MAX_LINES, `한 번에 ${MAX_LINES}종까지 살 수 있습니다.`)
  .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length, itemsError);

// 주소에 적은 모양을 바꾼다. 예: ?items=12:2,15:1
export const orderLinesText = z
  .string(itemsError)
  .regex(/^\d{1,15}:\d{1,7}(,\d{1,15}:\d{1,7})*$/, itemsError)
  .transform((value) =>
    value.split(",").map((item) => {
      const [productId, quantity] = item.split(":").map(Number);
      return { productId, quantity };
    }),
  )
  .pipe(orderLines);
