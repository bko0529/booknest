import { Router } from "express";
import { requireLogin } from "../../middlewares/auth.ts";
import { receiveImages, sendImage } from "../../middlewares/images.ts";
import {
  deleteProductById,
  getMyProduct,
  getMyProducts,
  getRecentTrades,
  getSellerStatus,
  postProduct,
  putProduct,
} from "./member-products.controller.ts";
import { MAX_PRODUCT_IMAGES, PRODUCT_IMAGES } from "./member-products.service.ts";

// 내가 판매하는 상품만 다룬다.
export const memberProductsRouter = Router();
memberProductsRouter.use(requireLogin);
memberProductsRouter.get("/", getMyProducts);
memberProductsRouter.post("/", receiveImages(MAX_PRODUCT_IMAGES), postProduct);
// "seller-status"가 상품 번호로 읽히지 않게 /:id보다 먼저 둔다.
memberProductsRouter.get("/seller-status", getSellerStatus);
memberProductsRouter.get("/:id", getMyProduct);
memberProductsRouter.put("/:id", receiveImages(MAX_PRODUCT_IMAGES), putProduct);
memberProductsRouter.delete("/:id", deleteProductById);

// 상품 사진은 누구나 볼 수 있다. 지운 사진이 계속 보이지 않게 브라우저가 매번 서버에 확인한다.
export const productImagesRouter = Router();
productImagesRouter.get("/:name", sendImage(PRODUCT_IMAGES, "no-cache"));

export const recentTradesRouter = Router();
recentTradesRouter.get("/", requireLogin, getRecentTrades);
