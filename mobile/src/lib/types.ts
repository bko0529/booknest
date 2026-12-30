import type { grades, productTypes } from './labels';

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
