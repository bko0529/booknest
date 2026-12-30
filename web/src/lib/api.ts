import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type {
  buybackStatuses,
  disputeReasons,
  disputeStatuses,
  inquiryStatuses,
  memberProductStatuses,
  offerStatuses,
  readingStatuses,
  orderStatuses,
  payoutMethods,
  pointReasons,
  productTypes,
  reportReasons,
  reportStatuses,
  returnReasons,
  returnStatuses,
  settlementStatuses,
  supportCategories,
  tradeStatuses,
} from "./labels";
import { loginPath } from "./login-path";

const backendUrl = process.env.BACKEND_URL ?? "http://localhost:4000";

export type Term = { type: string; version: string; title: string; content: string };

// 서버에 연결하지 못하면 오류를 던진다. 화면에는 app/error.tsx의 공통 안내가 나온다.
export async function getTerms(): Promise<Term[]> {
  const res = await fetch(`${backendUrl}/api/terms`, { cache: "no-store" });
  if (!res.ok) throw new Error(`약관 조회 실패: ${res.status}`);
  return (await res.json()).terms;
}

export type Me = {
  id: number;
  nickname: string;
  role: "USER" | "ADMIN";
  email: string;
  name: string;
  birthDate: string;
  phone: string;
  pointBalance: number;
};

// 브라우저가 보낸 로그인 쿠키를 Express에 그대로 전달한다. 로그인하지 않았으면 null.
async function fetchWithSession(path: string): Promise<Response | null> {
  const session = (await cookies()).get("session")?.value;
  if (!session) return null;
  const res = await fetch(`${backendUrl}${path}`, {
    cache: "no-store",
    headers: { Cookie: `session=${session}` },
  });
  return res.status === 401 ? null : res;
}

async function fetchMe(): Promise<Me | null> {
  const res = await fetchWithSession("/api/users/me");
  if (!res) return null;
  if (!res.ok) throw new Error(`내 정보 조회 실패: ${res.status}`);
  return res.json();
}

// 상단 메뉴에서 쓴다. 서버에 문제가 있어도 화면 전체가 멈추지 않게 null로 답한다.
export async function getMe(): Promise<Me | null> {
  // cookies()는 요청이 올 때까지 기다리게 하므로 try 밖에서 먼저 부른다.
  await cookies();
  try {
    return await fetchMe();
  } catch {
    return null;
  }
}

// 로그인해야 볼 수 있는 화면에서 쓴다. 로그인하지 않았으면 로그인 화면으로 보내고,
// 서버에 문제가 있으면 오류를 던져 공통 안내를 보여준다.
export async function requireMe(): Promise<Me> {
  return (await fetchMe()) ?? redirect("/login");
}

// 관리자 화면에서 쓴다. 관리자가 아니면 첫 화면으로 보낸다. 서버의 관리자 API도 권한을 따로 확인한다.
export async function requireAdmin(): Promise<Me> {
  const me = await requireMe();
  return me.role === "ADMIN" ? me : redirect("/");
}

export type Category = { id: number; name: string };

export async function getCategories(): Promise<Category[]> {
  const res = await fetch(`${backendUrl}/api/categories`, { cache: "no-store" });
  if (!res.ok) throw new Error(`카테고리 조회 실패: ${res.status}`);
  return (await res.json()).categories;
}

export type AdminBook = {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  listPrice: number;
  price: number;
  stock: number;
  status: "ON_SALE" | "SOLD_OUT" | "STOPPED";
};
export type AdminBookDetails = AdminBook & { description: string | null; toc: string | null };
export type StockLevel = "SOLD_OUT" | "LOW";
export type AdminBookList = { books: (AdminBook & { lowStock: boolean })[]; total: number; page: number; pageSize: number };

// 로그인 쿠키를 붙여 관리자 API를 부른다. requireAdmin()으로 확인한 뒤에 쓴다.
async function fetchAdmin(path: string): Promise<Response> {
  const res = (await fetchWithSession(`/api/admin${path}`)) ?? redirect("/login");
  if (!res.ok && res.status !== 404) throw new Error(`관리자 API 조회 실패: ${path} ${res.status}`);
  return res;
}

export async function getAdminBooks(
  query: string,
  stock: StockLevel | undefined,
  page: number,
): Promise<AdminBookList> {
  const params = new URLSearchParams({ query, page: page.toString(), ...(stock && { stock }) });
  const res = await fetchAdmin(`/books?${params}`);
  return res.json();
}

// 없는 도서이면 null
export async function getAdminBook(id: number): Promise<AdminBookDetails | null> {
  const res = await fetchAdmin(`/books/${id}`);
  return res.ok ? res.json() : null;
}

export type WaitingDelivery = {
  id: number;
  status: "READY" | "PREPARING";
  orderNo: string;
  orderedAt: string;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
  shipDeadline: string | null; // 회원 중고에만 있다
  items: (Pick<CartItem, "title" | "type" | "grade" | "quantity"> & { id: number })[];
};
export type WaitingDeliveryList = { deliveries: WaitingDelivery[]; total: number; page: number; pageSize: number };

export async function getWaitingDeliveries(page: string): Promise<WaitingDeliveryList> {
  const res = await fetchAdmin(`/deliveries?${new URLSearchParams({ page })}`);
  return res.json();
}

// 내가 판 상품 중 발송할 주문
export async function getMyDeliveries(page: string, path: string): Promise<WaitingDeliveryList> {
  const res = (await fetchWithSession(`/api/deliveries?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`발송할 주문 조회 실패: ${res.status}`);
  return res.json();
}

export async function getCarriers(): Promise<string[]> {
  const res = await fetch(`${backendUrl}/api/carriers`, { cache: "no-store" });
  if (!res.ok) throw new Error(`택배사 조회 실패: ${res.status}`);
  return (await res.json()).carriers;
}

export type ReturnReason = keyof typeof returnReasons;
export type ReturnStatus = keyof typeof returnStatuses;
export type Claim = {
  orderId: number;
  orderNo: string;
  orderedAt: string;
  nickname: string;
  itemId: number;
  title: string;
  type: CartItem["type"];
  grade: Grade | null;
  price: number;
  quantity: number;
  payAmount: number;
  paymentMethod: string;
  refundAmount: number | null;
  refundPoint: number | null;
};
export type ReturnSummary = Claim & { id: number; reason: ReturnReason; status: ReturnStatus; requestedAt: string };
export type ReturnRequest = ReturnSummary & {
  detail: string;
  imageUrls: string[];
  rejectReason: string | null;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  // 아직 환불하지 않은 요청에만 있다.
  estimate: Refund | null;
};
type Page = { total: number; page: number; pageSize: number };

export async function getCanceledItems(page: string): Promise<Page & { items: Claim[] }> {
  const res = await fetchAdmin(`/canceled-items?${new URLSearchParams({ page })}`);
  return res.json();
}

export async function getReturns(page: string): Promise<Page & { requests: ReturnSummary[] }> {
  const res = await fetchAdmin(`/return-requests?${new URLSearchParams({ page })}`);
  return res.json();
}

// 없는 요청이면 null
export async function getReturn(id: string): Promise<ReturnRequest | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetchAdmin(`/return-requests/${id}`);
  return res.ok ? res.json() : null;
}

export type BookCard = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  newPrice: number | null;
  newStatus: "ON_SALE" | "SOLD_OUT" | null;
  usedLowestPrice: number | null;
};
export type UsedBookCard = {
  productId: number;
  bookId: number;
  title: string;
  author: string;
  coverUrl: string | null;
  type: "BUYBACK" | "MEMBER";
  grade: "BEST" | "GOOD" | "FAIR";
  price: number;
};
export type FeaturedBooks = { bestsellers: BookCard[]; newReleases: BookCard[]; usedBooks: UsedBookCard[] };

export async function getFeaturedBooks(): Promise<FeaturedBooks> {
  const res = await fetch(`${backendUrl}/api/books/featured`, { cache: "no-store" });
  if (!res.ok) throw new Error(`메인 화면 도서 조회 실패: ${res.status}`);
  return res.json();
}

export type SearchedBook = BookCard & {
  buybackCount: number;
  memberCount: number;
  ratingAvg: number;
  reviewCount: number;
};
export type SearchResult = { books: SearchedBook[]; total: number; page: number; pageSize: number };

// 조건이 잘못되었으면(예: 최소 가격이 최대 가격보다 큼) 서버의 안내 문구를 돌려준다.
export async function searchBooks(params: URLSearchParams): Promise<SearchResult | { message: string }> {
  const res = await fetch(`${backendUrl}/api/books?${params}`, { cache: "no-store" });
  if (!res.ok && res.status !== 400) throw new Error(`도서 검색 실패: ${res.status}`);
  return res.json();
}

type Grade = UsedBookCard["grade"];
export type NewProduct = { id: number; price: number; status: "ON_SALE" | "SOLD_OUT" };
export type BuybackProduct = { id: number; grade: Grade; price: number };
export type MemberProduct = BuybackProduct & {
  shippingFee: number;
  description: string | null;
  ownerNote: string | null; // 전 주인의 한 줄
  imageUrls: string[] | null;
  sellerId: number;
  sellerNickname: string;
  sellerRating: number | null;
  questionCount: number;
  acceptsOffers: boolean;
};
export type BookDetail = {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
  description: string | null;
  toc: string | null;
  ratingAvg: number;
  reviewCount: number;
  newProduct: NewProduct | null;
  buybackProducts: BuybackProduct[];
  memberProducts: MemberProduct[];
};

// 없는 도서이면 null. 제목과 본문에서 함께 쓰므로 한 요청에서 한 번만 부른다.
export const getBook = cache(async (id: string): Promise<BookDetail | null> => {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetch(`${backendUrl}/api/books/${id}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`도서 조회 실패: ${res.status}`);
  return res.json();
});

export type Question = {
  id: number;
  nickname: string; // 일부를 가린 닉네임
  question: string;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
  isMine: boolean;
};
export type QuestionPage = {
  product: {
    id: number;
    bookId: number;
    title: string;
    coverUrl: string | null;
    grade: Grade;
    price: number;
    shippingFee: number;
    status: "ON_SALE" | "HELD" | "SOLD";
    sellerId: number;
    sellerNickname: string;
  };
  questions: Question[];
  total: number;
  page: number;
  pageSize: number;
};

// 비회원도 볼 수 있다. 로그인했으면 내 질문인지도 알려준다. 없는 상품이면 null
export const getQuestions = cache(async (productId: string, page: string): Promise<QuestionPage | null> => {
  if (!/^[1-9]\d{0,14}$/.test(productId)) return null;
  const session = (await cookies()).get("session")?.value;
  const res = await fetch(`${backendUrl}/api/products/${productId}/questions?${new URLSearchParams({ page })}`, {
    cache: "no-store",
    headers: session ? { Cookie: `session=${session}` } : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`질문 조회 실패: ${res.status}`);
  return res.json();
});

export type SellerPage = {
  id: number;
  nickname: string;
  rating: number | null; // 아직 평점을 받지 않았으면 null
  bundleDiscount: number | null; // 묶음 할인을 정하지 않았으면 null
  products: {
    id: number;
    bookId: number;
    title: string;
    coverUrl: string | null;
    grade: Grade;
    price: number;
    shippingFee: number;
  }[];
  total: number;
  page: number;
  pageSize: number;
};

// 없는 판매자이면 null. 제목과 본문에서 함께 쓰므로 한 요청에서 한 번만 부른다.
export const getSeller = cache(async (id: string, page: string): Promise<SellerPage | null> => {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetch(`${backendUrl}/api/sellers/${id}?${new URLSearchParams({ page })}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`판매자 조회 실패: ${res.status}`);
  return res.json();
});

export type Review = {
  id: number;
  nickname: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: string;
};
export type ReviewList = { reviews: Review[]; total: number; page: number; pageSize: number };
// 구매확정 안 함, 쓸 수 있음, 이미 씀, 관리자가 삭제함
export type MyReview =
  | { status: "NOT_CONFIRMED" | "WRITABLE" | "REMOVED"; review: null }
  | { status: "WRITTEN"; review: Review };

export async function getReviews(bookId: number, page: string): Promise<ReviewList> {
  const res = await fetch(`${backendUrl}/api/books/${bookId}/reviews?${new URLSearchParams({ page })}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`리뷰 조회 실패: ${res.status}`);
  return res.json();
}

// 이 도서에 쓴 내 리뷰. 로그인하지 않았으면 null
export async function getMyReview(bookId: number): Promise<MyReview | null> {
  const res = await fetchWithSession(`/api/books/${bookId}/reviews/mine`);
  if (!res) return null;
  if (!res.ok) throw new Error(`내 리뷰 조회 실패: ${res.status}`);
  return res.json();
}

// 상품마다 내가 마지막으로 보낸 가격 제안과 지금까지 제안한 횟수
export type MyOffer = {
  productId: number;
  price: number;
  status: keyof typeof offerStatuses;
  expiresAt: string; // 답을 기다리면 답변 기한, 수락됐으면 구매 기한
  count: number;
};

// 로그인하지 않았으면 비어 있다.
export async function getMyOffers(bookId: number): Promise<MyOffer[]> {
  const res = await fetchWithSession(`/api/price-offers?${new URLSearchParams({ bookId: String(bookId) })}`);
  if (!res) return [];
  if (!res.ok) throw new Error(`가격 제안 조회 실패: ${res.status}`);
  return (await res.json()).offers;
}

// 관심 도서인지 알려준다. 로그인하지 않았으면 null
export async function getWish(bookId: number): Promise<{ wished: boolean; targetPrice: number | null } | null> {
  const res = await fetchWithSession(`/api/wishlists/${bookId}`);
  if (!res) return null;
  if (!res.ok) throw new Error(`관심 도서 확인 실패: ${res.status}`);
  return res.json();
}

// targetPrice는 희망 가격. 정하지 않았으면 null
export type WishedBook = BookCard & { listPrice: number; targetPrice: number | null };

export async function getWishlist(): Promise<WishedBook[]> {
  const res = (await fetchWithSession("/api/wishlists")) ?? redirect("/login");
  if (!res.ok) throw new Error(`관심 도서 조회 실패: ${res.status}`);
  return (await res.json()).books;
}

export type CartItem = {
  productId: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  type: "NEW" | "BUYBACK" | "MEMBER";
  grade: Grade | null;
  price: number;
  offered: boolean; // 수락된 가격 제안으로 사는지. 그러면 price가 제안한 가격이다.
  priceWhenAdded: number;
  quantity: number;
  status: "AVAILABLE" | "NOT_ENOUGH_STOCK" | "SOLD_OUT" | "HELD" | "SOLD" | "STOPPED";
  selected: boolean;
};
// sellerId가 null이면 북네스트가 보내는 묶음이다. 금액은 선택한 상품만 더한 값이다.
export type CartGroup = {
  sellerId: number | null;
  sellerNickname: string | null;
  itemsAmount: number;
  bundleDiscount: number | null; // 판매 회원이 정한 묶음 할인 금액. 없으면 null
  discountAmount: number; // 적용된 묶음 할인
  shippingFee: number;
  items: CartItem[];
};
export type Cart = {
  groups: CartGroup[];
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
  totalAmount: number;
};

export async function getCart(): Promise<Cart> {
  const res = (await fetchWithSession("/api/cart-items")) ?? redirect(loginPath("/cart"));
  if (!res.ok) throw new Error(`장바구니 조회 실패: ${res.status}`);
  return res.json();
}

export type Address = {
  id: number;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  addressDetail: string;
  isDefault: boolean;
};

// 기본 배송지가 맨 앞에 온다. path는 로그인한 뒤 돌아올 화면이다.
export async function getAddresses(path: string): Promise<Address[]> {
  const res = (await fetchWithSession("/api/addresses")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`배송지 조회 실패: ${res.status}`);
  return (await res.json()).addresses;
}

export type SettlementAccount = { bankName: string; accountNumber: string; accountHolder: string };

// 아직 등록하지 않았으면 null이다.
export async function getSettlementAccount(path: string): Promise<SettlementAccount | null> {
  const res = (await fetchWithSession("/api/users/me/settlement-account")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`정산 계좌 조회 실패: ${res.status}`);
  return (await res.json()).account;
}

// 내가 정한 묶음 할인 금액. 할인하지 않으면 null
export async function getBundleDiscount(path: string): Promise<number | null> {
  const res = (await fetchWithSession("/api/users/me/bundle-discount")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`묶음 할인 조회 실패: ${res.status}`);
  return (await res.json()).amount;
}

export async function getBanks(): Promise<string[]> {
  const res = await fetch(`${backendUrl}/api/banks`, { cache: "no-store" });
  if (!res.ok) throw new Error(`은행 조회 실패: ${res.status}`);
  return (await res.json()).banks;
}

export type SellerStatus = { hasAccount: boolean; restrictedUntil: string | null };

// 새로 판매 등록할 수 있는지 확인한다.
export async function getSellerStatus(path: string): Promise<SellerStatus> {
  const res = (await fetchWithSession("/api/member-products/seller-status")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`판매 회원 상태 조회 실패: ${res.status}`);
  return res.json();
}

// 도서 정보 API나 북네스트에서 찾은 도서
export type FoundBook = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedDate: string | null;
  listPrice: number;
  coverUrl: string | null;
};
// 등급별 매입가. null인 등급은 매입하지 않는다.
export type GradePrices = Record<Grade, number | null>;
export type BuybackQuote = { book: FoundBook; prices: GradePrices; unavailable: "NO_PRICE" | "ENOUGH_STOCK" | null };

// 없는 도서이면 null
export async function getBuybackQuote(isbn: string): Promise<BuybackQuote | null> {
  if (!/^\d{13}$/.test(isbn)) return null;
  const res = (await fetchWithSession(`/api/buyback-quotes?${new URLSearchParams({ isbn })}`)) ?? redirect("/login");
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`매입가 조회 실패: ${res.status}`);
  return res.json();
}

// 팔 때 가격 비교. 매입 불가이면 까닭만, 최근 거래가 없으면 member가 null
export type SellComparison = {
  book: FoundBook;
  grade: Grade;
  booknest: { unavailable: "NO_PRICE" | "ENOUGH_STOCK" } | { unavailable: null; cash: number; point: number };
  member: { averagePrice: number; count: number; fee: number; amount: number } | null;
};

// 가격 비교 화면에서 고른 도서와 등급
export type Chosen = { book: FoundBook; grade?: Grade };

// 주소에 담긴 도서와 등급을 읽는다. 없거나 잘못됐으면 undefined라서 처음부터 고르면 된다.
export async function findChosen(params: Record<string, string | string[] | undefined>): Promise<Chosen | undefined> {
  const { isbn, grade } = params;
  if (typeof isbn !== "string" || !/^\d{13}$/.test(isbn)) return undefined;
  const res = await fetchWithSession(`/api/book-lookups?${new URLSearchParams({ query: isbn })}`);
  if (!res?.ok) return undefined;
  const book = ((await res.json()).books as FoundBook[]).find((found) => found.isbn === isbn);
  return book && { book, grade: grade === "BEST" || grade === "GOOD" || grade === "FAIR" ? grade : undefined };
}

// AI로 글과 사진을 보내는 데 동의하는 내용
export type AiConsent = { version: string; title: string; content: string; agreed: boolean };

// 판매 준비 목록에 담은 도서
type ListingDraft = Omit<FoundBook, "publishedDate"> & { bookId: number };

export async function getListingDrafts(path: string): Promise<ListingDraft[]> {
  const res = (await fetchWithSession("/api/listing-drafts")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`판매 준비 목록 조회 실패: ${res.status}`);
  return (await res.json()).books;
}

type ShelfBook = { bookId: number; isbn: string; title: string; author: string; coverUrl: string | null };
export type ShelfItem = ShelfBook & {
  status: keyof typeof readingStatuses;
  startedOn: string | null; // 예: 2026-12-22
  finishedOn: string | null;
  noteCount: number;
};
export type Shelf = Omit<Page, "total"> & {
  status: ShelfItem["status"];
  counts: Record<ShelfItem["status"], number>;
  items: ShelfItem[];
};
export type ReadingNote = { id: number; sentence: string | null; page: number | null; thought: string | null; createdAt: string };

export async function getShelf(status: string, page: string, path: string): Promise<Shelf> {
  const res =
    (await fetchWithSession(`/api/bookshelf-items?${new URLSearchParams({ status, page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`책장 조회 실패: ${res.status}`);
  return res.json();
}

// 내 책장에 없는 도서이면 null
export async function getShelfItem(bookId: string, path: string): Promise<(ShelfItem & { notes: ReadingNote[] }) | null> {
  const res = (await fetchWithSession(`/api/bookshelf-items/${encodeURIComponent(bookId)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`독서 기록 조회 실패: ${res.status}`);
  return res.json();
}

// 구매확정한 도서 중 책장에 담지 않은 것
export async function getConfirmedBooks(page: string, path: string): Promise<Page & { books: ShelfBook[] }> {
  const res = (await fetchWithSession(`/api/confirmed-books?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`구매확정 도서 조회 실패: ${res.status}`);
  return res.json();
}

export type PricedBook = FoundBook & { prices: GradePrices };

export async function getBuybackPrices(query: string, page: string): Promise<Page & { books: PricedBook[] }> {
  const res = await fetchAdmin(`/buyback-prices?${new URLSearchParams({ query, page })}`);
  return res.json();
}

type BuybackSummary = {
  id: number;
  requestNo: string;
  status: keyof typeof buybackStatuses;
  payoutMethod: keyof typeof payoutMethods;
  createdAt: string;
  finalAmount: number | null;
};
export type BuybackHistory = Page & {
  requests: (BuybackSummary & { firstTitle: string; itemCount: number; expectedAmount: number })[];
};
export type BuybackDetail = BuybackSummary & {
  pickupNo: string | null;
  pickupAddress: string;
  returnFee: number;
  replyDeadline: string | null;
  canReply: boolean;
  // 매입이 확정되기 전에는 null
  payoutAmount: number | null;
  payout: { status: SettlementStatus; date: string } | null;
  items: {
    id: number;
    title: string;
    coverUrl: string | null;
    requestedGrade: Grade;
    expectedPrice: number;
    judgedGrade: Grade | "REJECT" | null;
    finalPrice: number | null;
    decision: "PENDING" | "ACCEPTED" | "RETURNED";
  }[];
};

export type BuybackItem = BuybackDetail["items"][number];
export type AdminBuybacks = Page & { requests: (BuybackHistory["requests"][number] & { nickname: string })[] };
export type AdminBuyback = BuybackDetail & { nickname: string; name: string; phone: string | null };

export async function getAdminBuybacks(page: string): Promise<AdminBuybacks> {
  const res = await fetchAdmin(`/buyback-requests?${new URLSearchParams({ page })}`);
  return res.json();
}

// 없는 신청이면 null
export async function getAdminBuyback(id: string): Promise<AdminBuyback | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetchAdmin(`/buyback-requests/${id}`);
  return res.ok ? res.json() : null;
}

export type WaitingItem = {
  id: number;
  title: string;
  isbn: string;
  coverUrl: string | null;
  requestId: number;
  requestNo: string;
  grade: Grade;
  boughtPrice: number;
  listPrice: number;
  // 판매 중인 새 책이 없으면 null
  newPrice: number | null;
};

// 매입했지만 아직 상품으로 등록하지 않은 책
export async function getWaitingItems(page: string): Promise<Page & { items: WaitingItem[] }> {
  const res = await fetchAdmin(`/buyback-products/waiting?${new URLSearchParams({ page })}`);
  return res.json();
}

export async function getBuybacks(page: string, path: string): Promise<BuybackHistory> {
  const res = (await fetchWithSession(`/api/buyback-requests?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`매입 신청 내역 조회 실패: ${res.status}`);
  return res.json();
}

// 내 매입 신청이 아니면 null
export async function getBuyback(id: string, path: string): Promise<BuybackDetail | null> {
  const res = (await fetchWithSession(`/api/buyback-requests/${encodeURIComponent(id)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`매입 신청 조회 실패: ${res.status}`);
  return res.json();
}

export type RecentTrades = {
  grades: { grade: Grade; averagePrice: number; count: number; trades: { price: number; completedAt: string }[] }[];
  newPrice: number | null;
};
export type MyProduct = {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  listPrice: number;
  grade: Grade;
  description: string;
  ownerNote: string | null;
  price: number;
  shippingFee: number;
  acceptsOffers: boolean;
  imageUrls: string[];
  hiddenReason: string | null;
  createdAt: string;
  status: keyof typeof tradeStatuses;
};
export type ListedProduct = MyProduct & { questionCount: number; waitingQuestionCount: number; waitingOfferCount: number };
export type MyProducts = { products: ListedProduct[]; total: number; page: number; pageSize: number };

export async function getMyProducts(page: string, path: string): Promise<MyProducts> {
  const res = (await fetchWithSession(`/api/member-products?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`판매 상품 조회 실패: ${res.status}`);
  return res.json();
}

export type ReceivedOffer = {
  id: number;
  productId: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  listedPrice: number;
  price: number;
  status: keyof typeof offerStatuses;
  expiresAt: string;
  createdAt: string;
  buyerNickname: string;
};

export async function getReceivedOffers(
  page: string,
  path: string,
): Promise<{ offers: ReceivedOffer[]; total: number; page: number; pageSize: number }> {
  const res =
    (await fetchWithSession(`/api/price-offers/received?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`받은 가격 제안 조회 실패: ${res.status}`);
  return res.json();
}

type SoldItem = {
  id: number; // 주문 상품 번호
  title: string;
  coverUrl: string | null;
  grade: Grade;
  saleAmount: number;
  orderNo: string;
};
export type Sale = SoldItem & {
  status: keyof typeof tradeStatuses;
  orderedAt: string;
  carrier: string | null;
  trackingNo: string | null;
  disputeId: number | null;
};
export type SaleList = { sales: Sale[]; total: number; page: number; pageSize: number };

export async function getSales(page: string, path: string): Promise<SaleList> {
  const res = (await fetchWithSession(`/api/sales?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`판매 내역 조회 실패: ${res.status}`);
  return res.json();
}

export type SettlementStatus = keyof typeof settlementStatuses;
// 분쟁 중인 상품은 아직 정산할 금액이 정해지지 않았다.
export type Settlement = SoldItem & { status: SettlementStatus } & (
    | { amount: null }
    | {
        amount: number;
        fee: number;
        shippingFee: number;
        scheduledDate: string; // 예: 2026-12-22
        confirmedAt: string;
        settledAt: string | null;
      }
  );
export type SettlementList = {
  settlements: Settlement[];
  status: SettlementStatus;
  counts: Record<SettlementStatus, number>;
  page: number;
  pageSize: number;
};

export async function getSettlements(status: string, page: string, path: string): Promise<SettlementList> {
  const res =
    (await fetchWithSession(`/api/settlements?${new URLSearchParams({ status, page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`정산 내역 조회 실패: ${res.status}`);
  return res.json();
}

// 내 상품이 아니면 null, 수정할 수 없는 상태이면 그 까닭을 돌려준다.
export async function getMyProduct(id: string, path: string): Promise<MyProduct | { reason: string } | null> {
  const res = (await fetchWithSession(`/api/member-products/${encodeURIComponent(id)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (res.status === 409) return { reason: (await res.json()).message };
  if (!res.ok) throw new Error(`판매 상품 조회 실패: ${res.status}`);
  return res.json();
}

export type OrderPreview = {
  groups: {
    sellerId: number | null;
    sellerNickname: string | null;
    itemsAmount: number;
    bundleDiscount: number | null;
    discountAmount: number;
    shippingFee: number;
    items: Omit<CartItem, "priceWhenAdded" | "status" | "selected">[];
  }[];
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
  pointUsed: number;
  payAmount: number;
  pointBalance: number;
};

// 살 수 없는 상품이 있으면 서버의 안내 문구를 돌려준다.
export async function getOrderPreview(items: string, path: string): Promise<OrderPreview | { message: string }> {
  const res =
    (await fetchWithSession(`/api/order-previews?${new URLSearchParams({ items })}`)) ?? redirect(loginPath(path));
  if (res.status >= 500) throw new Error(`결제 금액 조회 실패: ${res.status}`);
  return res.json();
}

export type Order = {
  id: number;
  orderNo: string;
  status: "PENDING" | "PAID" | "FAILED";
  payAmount: number;
  paymentMethod: string | null;
};

export type OrderedItem = Pick<
  CartItem,
  "productId" | "bookId" | "title" | "coverUrl" | "type" | "grade" | "price" | "quantity"
> & { id: number; status: keyof typeof orderStatuses };
type OrderSummary = { id: number; orderNo: string; orderedAt: string; payAmount: number };
export type OrderHistory = {
  orders: (OrderSummary & { items: OrderedItem[] })[];
  total: number;
  page: number;
  pageSize: number;
};
export type OrderDetail = OrderSummary & {
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
  pointUsed: number;
  paymentMethod: string;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
  groups: {
    sellerId: number | null;
    sellerNickname: string | null;
    shippingFee: number;
    discountAmount: number; // 이 배송에 지금 적용된 묶음 할인
    carrier: string | null;
    trackingNo: string | null;
    sellerRating: number | null; // 이 주문에 남긴 판매자 평점
    canRateSeller: boolean;
    // 취소하거나 환불한 상품에만 금액이 있고, 반품을 요청한 적이 있는 상품에만 처리 상태가 있다.
    items: (OrderedItem & {
      ownerNote: string | null; // 전 주인의 한 줄 (회원 중고)
      refundAmount: number | null;
      refundPoint: number | null;
      canReturn: boolean;
      canConfirm: boolean;
      canDispute: boolean;
      disputeId: number | null; // 분쟁을 신고한 상품에만 있다
      earnedPoint: number; // 구매확정하면 받을 적립금. 확정한 상품이면 받은 적립금
      returnStatus: ReturnStatus | null;
      rejectReason: string | null;
    })[];
  }[];
};

export async function getOrders(page: string, path: string): Promise<OrderHistory> {
  const res = (await fetchWithSession(`/api/orders?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`주문 내역 조회 실패: ${res.status}`);
  return res.json();
}

// 결제한 내 주문이 아니면 null
export async function getOrder(id: string, path: string): Promise<OrderDetail | null> {
  const res = (await fetchWithSession(`/api/orders/${encodeURIComponent(id)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`주문 조회 실패: ${res.status}`);
  return res.json();
}

export type Refund = {
  itemsAmount: number;
  discountDeduction: number; // 뺄 묶음 할인
  shippingRefund: number;
  shippingDeduction: number;
  refundPoint: number;
  refundAmount: number;
};
export type CancelPreview = Refund & { orderId: number; title: string; quantity: number };
export type ReturnPreview = {
  orderId: number;
  title: string;
  type: CartItem["type"];
  quantity: number;
  changeOfMind: Refund;
  sellerFault: Refund;
};

export const getCancelPreview = (itemId: string, path: string) =>
  getItemPreview<CancelPreview>(itemId, "cancel-preview", path);
export const getReturnPreview = (itemId: string, path: string) =>
  getItemPreview<ReturnPreview>(itemId, "return-preview", path);

export type DisputePreview = { orderId: number; title: string; reasons: DisputeReason[] };
export const getDisputePreview = (itemId: string, path: string) =>
  getItemPreview<DisputePreview>(itemId, "dispute-preview", path);

// 취소, 반품, 분쟁 신고를 할 수 없으면 이유를, 내 주문 상품이 아니면 null을 돌려준다.
async function getItemPreview<T>(itemId: string, name: string, path: string): Promise<T | { reason: string } | null> {
  const res =
    (await fetchWithSession(`/api/order-items/${encodeURIComponent(itemId)}/${name}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (res.status === 409) return { reason: (await res.json()).message };
  if (!res.ok) throw new Error(`주문 상품 조회 실패: ${res.status}`);
  return res.json();
}

export type DisputeReason = keyof typeof disputeReasons;
export type DisputeStatus = keyof typeof disputeStatuses;
type DisputeInfo = {
  id: number;
  reason: DisputeReason;
  status: DisputeStatus;
  openedAt: string;
  title: string;
  grade: Grade;
  amount: number;
  orderNo: string;
};
// 두 회원과 관리자에게 함께 보여주는 내용
export type DisputeContent = DisputeInfo & {
  detail: string;
  imageUrls: string[];
  reply: string | null;
  replyImageUrls: string[];
  replyDeadline: string;
  returnDeadline: string | null;
  returnCarrier: string | null;
  returnTrackingNo: string | null;
  closedAt: string | null;
  refundAmount: number | null;
  refundPoint: number | null;
};
// 주문 번호와 환불 금액은 구매 회원에게만 있다.
export type MyDispute = DisputeContent & {
  role: "BUYER" | "SELLER";
  canReply: boolean;
  canSendBack: boolean;
  orderId: number | null;
};

// 내가 신고했거나 내가 판 상품의 분쟁이 아니면 null
export async function getMyDispute(id: string, path: string): Promise<MyDispute | null> {
  const res = (await fetchWithSession(`/api/disputes/${encodeURIComponent(id)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`분쟁 조회 실패: ${res.status}`);
  return res.json();
}

type DisputeParties = { buyerNickname: string; sellerNickname: string };
export type DisputeSummary = DisputeInfo & DisputeParties & { replied: boolean };

export async function getDisputes(page: string): Promise<Page & { disputes: DisputeSummary[] }> {
  const res = await fetchAdmin(`/disputes?${new URLSearchParams({ page })}`);
  return res.json();
}

export type AdminDispute = DisputeContent &
  DisputeParties & {
    restrictedUntil: string | null; // 판매 회원이 판매 제한 중일 때만 있다
    estimate: Pick<Refund, "refundAmount" | "refundPoint"> | null; // 아직 끝나지 않은 분쟁에만 있다
  };

export async function getDispute(id: string): Promise<AdminDispute | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetchAdmin(`/disputes/${id}`);
  return res.ok ? res.json() : null;
}

export type ReportReason = keyof typeof reportReasons;
type AdminProduct = {
  id: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  price: number;
  status: keyof typeof memberProductStatuses;
  sellerId: number;
  sellerNickname: string;
};
export type ReportedProduct = AdminProduct & { reportCount: number; firstReportedAt: string };
export type HiddenProduct = AdminProduct & { hiddenReason: string };
export type MemberProductDetail = AdminProduct & {
  shippingFee: number;
  description: string | null;
  ownerNote: string | null;
  imageUrls: string[];
  hiddenReason: string | null;
  createdAt: string;
  reports: {
    id: number;
    reason: ReportReason;
    detail: string;
    reporterNickname: string;
    status: keyof typeof reportStatuses;
    createdAt: string;
    handledAt: string | null;
  }[];
};

export async function getReportedProducts(page: string): Promise<Page & { products: ReportedProduct[] }> {
  const res = await fetchAdmin(`/reported-products?${new URLSearchParams({ page })}`);
  return res.json();
}

export async function getHiddenProducts(page: string): Promise<Page & { products: HiddenProduct[] }> {
  const res = await fetchAdmin(`/hidden-products?${new URLSearchParams({ page })}`);
  return res.json();
}

// 회원 중고 상품이 아니면 null
export async function getMemberProduct(id: string): Promise<MemberProductDetail | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetchAdmin(`/member-products/${id}`);
  return res.ok ? res.json() : null;
}

export type Notification = {
  id: number;
  title: string;
  content: string;
  linkPath: string | null;
  read: boolean;
  createdAt: string;
};
export type NotificationList = {
  notifications: Notification[];
  unreadCount: number;
  total: number;
  page: number;
  pageSize: number;
};

export type PointHistoryList = {
  balance: number;
  histories: {
    id: number;
    amount: number;
    reason: keyof typeof pointReasons;
    orderId: number | null;
    orderNo: string | null;
    createdAt: string;
  }[];
  total: number;
  page: number;
  pageSize: number;
};

export async function getPointHistories(page: string, path: string): Promise<PointHistoryList> {
  const res =
    (await fetchWithSession(`/api/point-histories?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`적립금 내역 조회 실패: ${res.status}`);
  return res.json();
}

export async function getNotifications(page: string, path: string): Promise<NotificationList> {
  const res =
    (await fetchWithSession(`/api/notifications?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`알림 조회 실패: ${res.status}`);
  return res.json();
}

// 상단 메뉴에서 쓴다. 알 수 없으면 0으로 답해 화면 전체가 멈추지 않게 한다.
export async function getUnreadCount(): Promise<number> {
  await cookies();
  try {
    const res = await fetchWithSession("/api/notifications/unread-count");
    return res?.ok ? (await res.json()).unreadCount : 0;
  } catch {
    return 0;
  }
}

export type SupportCategory = keyof typeof supportCategories;
export type Faq = { id: number; category: SupportCategory; question: string; answer: string };

export async function getFaqs(): Promise<Faq[]> {
  const res = await fetch(`${backendUrl}/api/faqs`, { cache: "no-store" });
  if (!res.ok) throw new Error(`자주 묻는 질문 조회 실패: ${res.status}`);
  return (await res.json()).faqs;
}

export type InquirySummary = {
  id: number;
  category: SupportCategory;
  title: string;
  status: keyof typeof inquiryStatuses;
  createdAt: string;
};
export type Inquiry = InquirySummary & {
  content: string;
  imageUrls: string[];
  answer: string | null;
  answeredAt: string | null;
  target:
    | { kind: "ORDER_ITEM"; id: number; orderId: number; orderNo: string; title: string; bought: boolean }
    | { kind: "BUYBACK"; id: number; requestNo: string; title: string }
    | null;
};
// 문의에 첨부할 수 있는 내 내역
export type InquiryTargets = {
  orderItems: { id: number; orderNo: string; title: string; orderedAt: string; bought: boolean; memberTrade: boolean }[];
  buybacks: { id: number; requestNo: string; title: string; createdAt: string }[];
};

export async function getInquiryTargets(path: string): Promise<InquiryTargets> {
  const res = (await fetchWithSession("/api/inquiry-targets")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`첨부할 내역 조회 실패: ${res.status}`);
  return res.json();
}

export async function getMyInquiries(page: string, path: string): Promise<Page & { inquiries: InquirySummary[] }> {
  const res = (await fetchWithSession(`/api/inquiries?${new URLSearchParams({ page })}`)) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`문의 내역 조회 실패: ${res.status}`);
  return res.json();
}

// 내 문의가 아니면 null
export async function getMyInquiry(id: string, path: string): Promise<Inquiry | null> {
  const res = (await fetchWithSession(`/api/inquiries/${encodeURIComponent(id)}`)) ?? redirect(loginPath(path));
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`문의 조회 실패: ${res.status}`);
  return res.json();
}

export async function getAdminInquiries(filter: {
  category?: SupportCategory;
  status?: InquirySummary["status"];
  page: string;
}): Promise<Page & { inquiries: (InquirySummary & { nickname: string })[] }> {
  const { category, status, page } = filter;
  const params = new URLSearchParams({ page, ...(category && { category }), ...(status && { status }) });
  const res = await fetchAdmin(`/inquiries?${params}`);
  return res.json();
}

// 없는 문의이면 null
export async function getAdminInquiry(id: string): Promise<(Inquiry & { nickname: string }) | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null;
  const res = await fetchAdmin(`/inquiries/${id}`);
  return res.ok ? res.json() : null;
}

export type SalesReport = {
  sales: { type: keyof typeof productTypes; quantity: number; revenue: number }[];
  totalQuantity: number;
  totalRevenue: number;
};

// 기간이 잘못됐으면 안내 문구를 돌려준다.
export async function getSalesReport(from: string, to: string): Promise<SalesReport | string> {
  const res = (await fetchWithSession(`/api/admin/sales-reports?${new URLSearchParams({ from, to })}`)) ?? redirect("/login");
  if (res.status === 400) return (await res.json()).message;
  if (!res.ok) throw new Error(`판매 현황 조회 실패: ${res.status}`);
  return res.json();
}

// 탈퇴를 막는 일. 비어 있으면 탈퇴할 수 있다.
export type WithdrawalBlocker = {
  code: "ORDER" | "SALE" | "RETURN" | "DISPUTE" | "BUYBACK" | "PRODUCT" | "SETTLEMENT";
  label: string;
  count: number;
};

export async function getWithdrawalBlockers(path: string): Promise<WithdrawalBlocker[]> {
  const res = (await fetchWithSession("/api/users/me/withdrawal-blockers")) ?? redirect(loginPath(path));
  if (!res.ok) throw new Error(`탈퇴 조건 조회 실패: ${res.status}`);
  return (await res.json()).blockers;
}
