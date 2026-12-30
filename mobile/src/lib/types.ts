import type {
  buybackStatuses,
  cartProblems,
  disputeReasons,
  disputeStatuses,
  grades,
  inquiryStatuses,
  judgedGrades,
  offerStatuses,
  orderStatuses,
  payoutMethods,
  pointReasons,
  productTypes,
  returnStatuses,
  settlementStatuses,
  supportCategories,
  tradeStatuses,
} from './labels';

export type SaleType = keyof typeof productTypes;
export type Grade = keyof typeof grades;

export type BookCard = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  newPrice: number | null;
  newStatus: 'ON_SALE' | 'SOLD_OUT' | null;
  usedLowestPrice: number | null;
};
export type UsedBookCard = {
  productId: number;
  bookId: number;
  title: string;
  author: string;
  coverUrl: string | null;
  type: 'BUYBACK' | 'MEMBER';
  grade: Grade;
  price: number;
};
export type FeaturedBooks = {
  bestsellers: BookCard[];
  newReleases: BookCard[];
  usedBooks: UsedBookCard[];
};
export type SearchedBook = BookCard & {
  buybackCount: number;
  memberCount: number;
  ratingAvg: number;
  reviewCount: number;
};
export type Category = { id: number; name: string };

export type BuybackProduct = { id: number; grade: Grade; price: number };
export type MemberProduct = BuybackProduct & {
  shippingFee: number;
  description: string | null;
  ownerNote: string | null; // 전 주인의 한 줄
  imageUrls: string[] | null;
  sellerId: number;
  sellerNickname: string;
  sellerRating: number | null;
  acceptsOffers: boolean;
  questionCount: number;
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
  newProduct: {
    id: number;
    price: number;
    status: 'ON_SALE' | 'SOLD_OUT';
  } | null;
  buybackProducts: BuybackProduct[];
  memberProducts: MemberProduct[];
};
export type Review = {
  id: number;
  nickname: string;
  rating: number;
  content: string;
  imageUrls: string[];
  createdAt: string;
};
export type MyReview =
  | { status: 'NOT_CONFIRMED' | 'WRITABLE' | 'REMOVED'; review: null }
  | { status: 'WRITTEN'; review: Review };

export type Address = {
  id: number;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  addressDetail: string;
  isDefault: boolean;
};

export type CartItem = {
  productId: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  type: SaleType;
  grade: Grade | null;
  price: number;
  offered: boolean; // 수락된 가격 제안으로 사는지. 그러면 price가 제안한 가격이다.
  priceWhenAdded: number;
  quantity: number;
  status: 'AVAILABLE' | keyof typeof cartProblems;
  selected: boolean;
};
// sellerId가 null이면 북네스트가 보내는 묶음이다. 금액은 선택한 상품만 더한 값이다.
type SaleGroup<Item> = {
  sellerId: number | null;
  sellerNickname: string | null;
  itemsAmount: number;
  bundleDiscount: number | null; // 판매 회원이 정한 묶음 할인 금액. 없으면 null
  discountAmount: number; // 적용된 묶음 할인
  shippingFee: number;
  items: Item[];
};
type Amounts = {
  itemsAmount: number;
  discountAmount: number;
  shippingFee: number;
};
export type Cart = Amounts & {
  groups: SaleGroup<CartItem>[];
  totalAmount: number;
};
export type OrderPreview = Amounts & {
  groups: SaleGroup<Omit<CartItem, 'priceWhenAdded' | 'status' | 'selected'>>[];
  pointUsed: number;
  payAmount: number;
  pointBalance: number;
};

export type Order = {
  id: number;
  orderNo: string;
  status: 'PENDING' | 'PAID' | 'FAILED';
  payAmount: number;
};
export type OrderedItem = Pick<
  CartItem,
  | 'productId'
  | 'bookId'
  | 'title'
  | 'coverUrl'
  | 'type'
  | 'grade'
  | 'price'
  | 'quantity'
> & { id: number; status: keyof typeof orderStatuses };
export type OrderSummary = {
  id: number;
  orderNo: string;
  orderedAt: string;
  payAmount: number;
  items: OrderedItem[];
};
export type OrderDetail = Omit<OrderSummary, 'items'> &
  Amounts & {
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
      discountAmount: number;
      carrier: string | null;
      trackingNo: string | null;
      sellerRating: number | null; // 이 주문에 남긴 판매자 평점
      canRateSeller: boolean;
      // 취소하거나 환불한 상품에만 금액이, 반품을 요청한 적이 있는 상품에만 처리 상태가 있다.
      items: (OrderedItem & {
        ownerNote: string | null;
        refundAmount: number | null;
        refundPoint: number | null;
        canReturn: boolean;
        canConfirm: boolean;
        canDispute: boolean;
        disputeId: number | null;
        earnedPoint: number; // 구매확정하면 받을 적립금. 확정한 상품이면 받은 적립금
        returnStatus: keyof typeof returnStatuses | null;
        rejectReason: string | null;
      })[];
    }[];
  };
export type Refund = {
  itemsAmount: number;
  discountDeduction: number; // 뺄 묶음 할인
  shippingRefund: number;
  shippingDeduction: number;
  refundPoint: number;
  refundAmount: number;
};
export type CancelPreview = Refund & { title: string; quantity: number };
export type ReturnPreview = {
  title: string;
  type: SaleType;
  quantity: number;
  changeOfMind: Refund;
  sellerFault: Refund;
};
export type DisputePreview = {
  title: string;
  reasons: (keyof typeof disputeReasons)[];
};
export type Dispute = {
  id: number;
  role: 'BUYER' | 'SELLER';
  status: keyof typeof disputeStatuses;
  reason: keyof typeof disputeReasons;
  openedAt: string;
  title: string;
  grade: Grade;
  amount: number;
  orderNo: string;
  detail: string;
  imageUrls: string[];
  reply: string | null;
  replyImageUrls: string[];
  replyDeadline: string;
  returnDeadline: string | null;
  returnCarrier: string | null;
  returnTrackingNo: string | null;
  closedAt: string | null;
  refundAmount: number | null; // 환불 금액은 구매 회원에게만 있다.
  refundPoint: number | null;
  canReply: boolean;
  canSendBack: boolean;
};

export type Notification = {
  id: number;
  title: string;
  content: string;
  linkPath: string | null;
  read: boolean;
  createdAt: string;
};

export type Term = {
  type: string;
  version: string;
  title: string;
  content: string;
};
export type Profile = {
  id: number;
  nickname: string;
  role: 'USER' | 'ADMIN';
  email: string;
  name: string;
  birthDate: string;
  phone: string;
  pointBalance: number;
};
export type SettlementAccount = {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
};
export type PointHistory = {
  id: number;
  reason: keyof typeof pointReasons;
  amount: number; // 쓰거나 사라진 적립금은 음수
  orderId: number | null;
  orderNo: string | null;
  createdAt: string;
};
export type WithdrawalBlocker = {
  code:
    | 'ORDER'
    | 'SALE'
    | 'RETURN'
    | 'DISPUTE'
    | 'BUYBACK'
    | 'PRODUCT'
    | 'SETTLEMENT';
  label: string;
  count: number;
};

// 도서 정보 API나 북네스트에서 찾은 도서
export type FoundBook = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  listPrice: number;
  coverUrl: string | null;
};
// 다른 화면에서 미리 고른 도서와 등급
export type Chosen = { book: FoundBook; grade?: Grade };

// 판매 준비 목록에 담은 도서
export type ListingDraft = FoundBook & { bookId: number };
export type AiConsent = {
  version: string;
  title: string;
  content: string;
  agreed: boolean;
};
export type RecommendedBook = {
  id: number;
  title: string;
  author: string;
  publisher: string;
  coverUrl: string | null;
  lowestPrice: number;
  reason: string;
};

type OfferStatus = keyof typeof offerStatuses;
export type MyOffer = {
  productId: number;
  price: number;
  status: OfferStatus;
  expiresAt: string; // 답을 기다리면 답변 기한, 수락됐으면 구매 기한
  count: number; // 이 상품에 지금까지 제안한 수
};
export type ReceivedOffer = {
  id: number;
  productId: number;
  bookId: number;
  title: string;
  coverUrl: string | null;
  grade: Grade;
  listedPrice: number;
  price: number;
  status: OfferStatus;
  expiresAt: string;
  createdAt: string;
  buyerNickname: string;
};

// 등급별 매입가. null인 등급은 매입하지 않는다.
export type GradePrices = Record<Grade, number | null>;
export type Unavailable = 'NO_PRICE' | 'ENOUGH_STOCK';
export type BuybackQuote = {
  prices: GradePrices;
  unavailable: Unavailable | null;
};
// 매입 불가이면 까닭만, 최근 거래가 없으면 member가 null
export type SellComparison = {
  booknest:
    | { unavailable: Unavailable }
    | { unavailable: null; cash: number; point: number };
  member: {
    averagePrice: number;
    count: number;
    fee: number;
    amount: number;
  } | null;
};
export type PayoutMethod = keyof typeof payoutMethods;
type BuybackBase = {
  id: number;
  requestNo: string;
  status: keyof typeof buybackStatuses;
  payoutMethod: PayoutMethod;
  createdAt: string;
  finalAmount: number | null;
};
export type BuybackSummary = BuybackBase & {
  firstTitle: string;
  itemCount: number;
  expectedAmount: number;
};
export type BuybackDetail = BuybackBase & {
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
    judgedGrade: keyof typeof judgedGrades | null;
    finalPrice: number | null;
    decision: 'PENDING' | 'ACCEPTED' | 'RETURNED';
  }[];
};

export type SellerStatus = {
  hasAccount: boolean;
  restrictedUntil: string | null;
};
export type RecentTrades = {
  grades: {
    grade: Grade;
    averagePrice: number;
    trades: { price: number; completedAt: string }[];
  }[];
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
export type ListedProduct = MyProduct & {
  questionCount: number;
  waitingQuestionCount: number;
  waitingOfferCount: number;
};
export type WaitingDelivery = {
  id: number;
  orderNo: string;
  orderedAt: string;
  recipient: string;
  phone: string;
  zipcode: string;
  address: string;
  deliveryMessage: string | null;
  shipDeadline: string | null;
  items: (Pick<CartItem, 'title' | 'grade' | 'quantity'> & { id: number })[];
};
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

export type ShelfBook = {
  bookId: number;
  isbn: string;
  title: string;
  author: string;
  coverUrl: string | null;
};
export type ReadingStatus = 'READING' | 'DONE';
export type ShelfItem = ShelfBook & {
  status: ReadingStatus;
  // 예: 2026-12-22
  startedOn: string | null;
  finishedOn: string | null;
  noteCount: number;
};
export type ReadingNote = {
  id: number;
  sentence: string | null;
  page: number | null;
  thought: string | null;
  createdAt: string;
};
export type ShelfDetail = ShelfItem & { notes: ReadingNote[] };

// 제일 싼 조합 찾기
export type Combination = Omit<
  OrderPreview,
  'pointUsed' | 'payAmount' | 'pointBalance'
> & { totalAmount: number };
type NamedBook = { bookId: number; title: string };
export type FoundCombination = {
  duplicated: NamedBook[]; // 2권 이상 담아 조합에서 뺀 도서
  unmatched: NamedBook[]; // 조건에 맞는 상품이 없는 도서
} & (
  | { current: Combination; best: Combination; isBetter: boolean }
  | { current: null; best: null; isBetter: false }
);

export type SellerProduct = Pick<
  MyProduct,
  'id' | 'bookId' | 'title' | 'coverUrl' | 'grade' | 'price' | 'shippingFee'
>;
export type Seller = {
  nickname: string;
  rating: number | null;
  bundleDiscount: number | null;
};

export type Question = {
  id: number;
  nickname: string; // 일부를 가린 닉네임
  question: string;
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
  isMine: boolean;
};
export type AskedProduct = SellerProduct & {
  status: 'ON_SALE' | 'HELD' | 'SOLD';
  sellerId: number;
  sellerNickname: string;
};

export type SupportCategory = keyof typeof supportCategories;
export type Faq = {
  id: number;
  category: SupportCategory;
  question: string;
  answer: string;
};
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
    | {
        kind: 'ORDER_ITEM';
        id: number;
        orderId: number;
        orderNo: string;
        title: string;
        bought: boolean;
      }
    | { kind: 'BUYBACK'; id: number; requestNo: string; title: string }
    | null;
};
// 문의에 첨부할 수 있는 내 내역
export type InquiryTargets = {
  orderItems: {
    id: number;
    title: string;
    orderedAt: string;
    bought: boolean;
    memberTrade: boolean;
  }[];
  buybacks: { id: number; title: string; createdAt: string }[];
};
