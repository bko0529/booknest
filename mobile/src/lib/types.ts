import type {
  cartProblems,
  grades,
  orderStatuses,
  pointReasons,
  productTypes,
  returnStatuses,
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
  code: string;
  label: string;
  count: number;
};
