import express from "express";
import { requireAdmin, requireLogin } from "./middlewares/auth.ts";
import { errorHandler, notFound } from "./middlewares/error.ts";
import { addressesRouter, addressLookupsRouter } from "./modules/addresses/addresses.routes.ts";
import {
  aiDescriptionsRouter,
  aiGradesRouter,
  bookRecommendationsRouter,
  shelfPhotosRouter,
} from "./modules/ai/ai.routes.ts";
import { adminBooksRouter, bookLookupsRouter, booksRouter, categoriesRouter } from "./modules/books/books.routes.ts";
import { adminBuybacksRouter, buybackQuotesRouter, buybackRequestsRouter } from "./modules/buybacks/buybacks.routes.ts";
import { cartCombinationsRouter } from "./modules/cart-combinations/cart-combinations.routes.ts";
import { cartRouter } from "./modules/cart/cart.routes.ts";
import { adminDeliveriesRouter, carriersRouter, deliveriesRouter } from "./modules/deliveries/deliveries.routes.ts";
import {
  adminDisputesRouter,
  disputeImagesRouter,
  disputesRouter,
  itemDisputesRouter,
} from "./modules/disputes/disputes.routes.ts";
import { healthRouter } from "./modules/health/health.routes.ts";
import { listingDraftsRouter } from "./modules/listing-drafts/listing-drafts.routes.ts";
import {
  memberProductsRouter,
  productImagesRouter,
  recentTradesRouter,
} from "./modules/member-products/member-products.routes.ts";
import { notificationsRouter } from "./modules/notifications/notifications.routes.ts";
import { orderItemsRouter, orderPreviewsRouter, ordersRouter } from "./modules/orders/orders.routes.ts";
import { pointHistoriesRouter } from "./modules/points/points.routes.ts";
import { priceOffersRouter, productOffersRouter } from "./modules/price-offers/price-offers.routes.ts";
import {
  adminProductQuestionsRouter,
  productQuestionsRouter,
  questionsRouter,
} from "./modules/product-questions/product-questions.routes.ts";
import { adminProductReportsRouter, productReportsRouter } from "./modules/product-reports/product-reports.routes.ts";
import { bookshelfRouter, confirmedBooksRouter, readingNotesRouter } from "./modules/reading/reading.routes.ts";
import { adminReturnsRouter, itemReturnsRouter } from "./modules/returns/returns.routes.ts";
import {
  adminReviewsRouter,
  bookReviewsRouter,
  reviewImagesRouter,
  reviewsRouter,
} from "./modules/reviews/reviews.routes.ts";
import { adminSalesReportsRouter } from "./modules/sales-reports/sales-reports.routes.ts";
import { sellComparisonsRouter } from "./modules/sell-comparisons/sell-comparisons.routes.ts";
import { sellersRouter } from "./modules/sellers/sellers.routes.ts";
import { salesRouter, settlementsRouter } from "./modules/settlements/settlements.routes.ts";
import {
  adminSupportRouter,
  faqsRouter,
  inquiriesRouter,
  inquiryImagesRouter,
  inquiryTargetsRouter,
} from "./modules/support/support.routes.ts";
import { authRouter } from "./modules/users/auth.routes.ts";
import { identityRouter } from "./modules/users/identity.routes.ts";
import { termsRouter } from "./modules/users/terms.routes.ts";
import { banksRouter, usersRouter } from "./modules/users/users.routes.ts";
import { wishlistsRouter } from "./modules/wishlists/wishlists.routes.ts";

export const app = express();

app.disable("x-powered-by");
app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/terms", termsRouter);
app.use("/api/identity-verifications", identityRouter);
app.use("/api/users", usersRouter);
app.use("/api/banks", banksRouter);
app.use("/api/auth", authRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/books", booksRouter, bookReviewsRouter);
app.use("/api/book-lookups", bookLookupsRouter);
app.use("/api/bookshelf-items", bookshelfRouter);
app.use("/api/confirmed-books", confirmedBooksRouter);
app.use("/api/reading-notes", readingNotesRouter);
app.use("/api/buyback-quotes", buybackQuotesRouter);
app.use("/api/buyback-requests", buybackRequestsRouter);
app.use("/api/member-products", memberProductsRouter);
app.use("/api/product-images", productImagesRouter);
app.use("/api/products", productReportsRouter, productQuestionsRouter, productOffersRouter);
app.use("/api/price-offers", priceOffersRouter);
app.use("/api/product-questions", questionsRouter);
app.use("/api/recent-trades", recentTradesRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/sales", salesRouter);
app.use("/api/sell-comparisons", sellComparisonsRouter);
app.use("/api/sellers", sellersRouter);
app.use("/api/settlements", settlementsRouter);
app.use("/api/review-images", reviewImagesRouter);
app.use("/api/wishlists", wishlistsRouter);
app.use("/api/ai-descriptions", aiDescriptionsRouter);
app.use("/api/ai-grades", aiGradesRouter);
app.use("/api/shelf-photos", shelfPhotosRouter);
app.use("/api/book-recommendations", bookRecommendationsRouter);
app.use("/api/listing-drafts", listingDraftsRouter);
app.use("/api/cart-items", cartRouter);
app.use("/api/cart-combinations", cartCombinationsRouter);
app.use("/api/order-previews", orderPreviewsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/order-items", orderItemsRouter, itemReturnsRouter, itemDisputesRouter);
app.use("/api/disputes", disputesRouter);
app.use("/api/dispute-images", disputeImagesRouter);
app.use("/api/carriers", carriersRouter);
app.use("/api/deliveries", deliveriesRouter);
app.use("/api/point-histories", pointHistoriesRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/faqs", faqsRouter);
app.use("/api/inquiries", inquiriesRouter);
app.use("/api/inquiry-targets", inquiryTargetsRouter);
app.use("/api/inquiry-images", inquiryImagesRouter);
app.use("/api/addresses", addressesRouter);
app.use("/api/address-lookups", addressLookupsRouter);

// /api/admin으로 시작하는 주소는 모두 관리자만 쓸 수 있다.
app.use(
  "/api/admin",
  requireLogin,
  requireAdmin,
  adminBooksRouter,
  adminBuybacksRouter,
  adminDeliveriesRouter,
  adminDisputesRouter,
  adminProductQuestionsRouter,
  adminProductReportsRouter,
  adminReturnsRouter,
  adminReviewsRouter,
  adminSalesReportsRouter,
  adminSupportRouter,
);

// 아래 두 줄은 항상 마지막에 둔다.
app.use(notFound);
app.use(errorHandler);
