import { type StaticScreenProps, useNavigation } from '@react-navigation/native';
import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AddToCart } from '../components/AddToCart';
import { BookCover } from '../components/books';
import { MyReview } from '../components/MyReview';
import { OfferPrice, OffersError } from '../components/OfferPrice';
import { Photos } from '../components/Photos';
import { BookWish } from '../components/WishControls';
import {
  Button,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { formatDate, won } from '../lib/format';
import { grades, productTypes } from '../lib/labels';
import { useSession } from '../lib/session';
import type {
  BookDetail,
  MemberProduct,
  MyOffer,
  Review,
  SaleType,
} from '../lib/types';
import { useLoad, usePages, useReturn } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

export function BookScreen({ route }: Props) {
  const { id } = route.params;
  const { data: book, error, reload } = useLoad<BookDetail>(`/api/books/${id}`);
  // 질문하거나 사고 돌아오면 바뀐 내용을 보여준다.
  useReturn(reload);
  if (!book) {
    return (
      <View style={styles.content}>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </View>
    );
  }
  const facts = [
    ['저자', book.author],
    ['출판사', book.publisher],
    ['출간일', book.publishedDate?.replaceAll('-', '. ') ?? '정보 없음'],
    ['ISBN', book.isbn],
    ['정가', won(book.listPrice)],
  ];
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.content}
    >
      <View style={styles.top}>
        <View style={styles.cover}>
          <BookCover url={book.coverUrl} />
        </View>
        <View style={styles.info}>
          <Text accessibilityRole="header" style={styles.title}>
            {book.title}
          </Text>
          <Text style={styles.text}>
            {book.reviewCount > 0
              ? `평점 ${book.ratingAvg.toFixed(1)} / 5 (리뷰 ${
                  book.reviewCount
                }개)`
              : '아직 평점이 없습니다.'}
          </Text>
          {facts.map(([name, value]) => (
            <Text key={name} style={styles.text}>
              <Text style={styles.sub}>{name} </Text>
              {value}
            </Text>
          ))}
        </View>
      </View>
      <BookWish book={book} />
      <Sales book={book} />
      <TextSection title="책 소개" text={book.description} />
      <TextSection title="목차" text={book.toc} />
      <Reviews bookId={book.id} onChanged={reload} />
    </ScrollView>
  );
}

const TextSection = ({ title, text }: { title: string; text: string | null }) =>
  text ? (
    <View style={styles.section}>
      <Heading>{title}</Heading>
      <Text style={styles.long}>{text}</Text>
    </View>
  ) : null;

const types: SaleType[] = ['NEW', 'BUYBACK', 'MEMBER'];

// 유형마다 가장 싼 가격을 나란히 보여준다. 누르면 그 유형의 판매 목록이 나온다.
function Sales({ book }: { book: BookDetail }) {
  // 목록은 서버에서 낮은 가격순으로 온다. 지금 살 수 없으면 null
  const lowest: Record<SaleType, number | null> = {
    NEW: book.newProduct?.status === 'ON_SALE' ? book.newProduct.price : null,
    BUYBACK: book.buybackProducts[0]?.price ?? null,
    MEMBER: book.memberProducts[0]?.price ?? null,
  };
  const prices = types.flatMap(type => lowest[type] ?? []);
  const best = prices.length > 0 ? Math.min(...prices) : null;
  const [selected, setSelected] = useState<SaleType>(
    types.find(type => best !== null && lowest[type] === best) ?? 'NEW',
  );
  const noPrice = (type: SaleType) =>
    type === 'NEW' && book.newProduct ? '품절' : '없음';

  return (
    <View style={styles.section}>
      <Heading>가격 비교</Heading>
      <Text style={styles.sub}>배송비를 뺀 가장 싼 가격입니다.</Text>
      <View accessibilityRole="tablist" style={styles.tabs}>
        {types.map(type => {
          const price = lowest[type];
          const on = selected === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setSelected(type)}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>
                {productTypes[type]}
              </Text>
              <Text style={styles.price}>
                {price === null ? noPrice(type) : won(price)}
              </Text>
              {price !== null && price === best && (
                <Text style={styles.best}>최저가</Text>
              )}
            </Pressable>
          );
        })}
      </View>
      <SaleList type={selected} book={book} />
    </View>
  );
}

function SaleList({ type, book }: { type: SaleType; book: BookDetail }) {
  if (type === 'NEW') {
    if (!book.newProduct) {
      return <Text style={styles.sub}>지금 판매하는 새 책이 없습니다.</Text>;
    }
    const { id, price, status } = book.newProduct;
    return (
      <Row price={price}>
        {status === 'ON_SALE' ? (
          <>
            <Text style={styles.text}>재고 있음</Text>
            <AddToCart productId={id} title={book.title} withQuantity />
          </>
        ) : (
          <Text style={styles.soldOut}>품절</Text>
        )}
      </Row>
    );
  }
  if (type === 'BUYBACK') {
    return book.buybackProducts.length === 0 ? (
      <Text style={styles.sub}>판매 중인 직매입 중고가 없습니다.</Text>
    ) : (
      book.buybackProducts.map(product => (
        <Row key={product.id} price={product.price}>
          <Text style={styles.text}>등급 {grades[product.grade]}</Text>
          <AddToCart productId={product.id} title={book.title} />
        </Row>
      ))
    );
  }
  return <MemberSales book={book} />;
}

function MemberSales({ book }: { book: BookDetail }) {
  const { user } = useSession();
  if (book.memberProducts.length === 0) {
    return <Text style={styles.sub}>판매 중인 회원 중고가 없습니다.</Text>;
  }
  return user ? (
    <MyOffers key={user.id} book={book} />
  ) : (
    <MemberList book={book} offers={[]} />
  );
}

// 내가 보낸 가격 제안을 함께 보여준다. 구매 화면에 다녀오면 다시 받는다.
function MyOffers({ book }: { book: BookDetail }) {
  const { data, error, reload } = useLoad<{ offers: MyOffer[] }>(
    `/api/price-offers?bookId=${book.id}`,
  );
  useReturn(reload);
  return (
    <>
      <OffersError message={error} />
      <MemberList book={book} offers={data?.offers} onOffered={reload} />
    </>
  );
}

type MemberListProps = {
  book: BookDetail;
  // 아직 받지 못했으면 가격 제안만 빼고 보여준다.
  offers?: MyOffer[];
  onOffered?: () => void;
};

const MemberList = ({ book, offers, onOffered }: MemberListProps) => (
  <>
    {book.memberProducts.map(product => (
      <Row
        key={product.id}
        price={product.price}
        note={
          product.shippingFee > 0
            ? `배송비 ${won(product.shippingFee)}`
            : '무료 배송'
        }
        footer={
          <>
            {offers && (
              <OfferPrice
                product={product}
                offer={offers.find(({ productId }) => productId === product.id)}
                onSent={() => onOffered?.()}
              />
            )}
            <ProductLinks product={product} />
          </>
        }
      >
        <Text style={styles.text}>등급 {grades[product.grade]}</Text>
        <Text style={styles.sub}>
          {product.sellerNickname} ·{' '}
          {product.sellerRating === null
            ? '판매자 평점 없음'
            : `판매자 평점 ${product.sellerRating.toFixed(1)}`}
        </Text>
        {product.ownerNote && (
          <Text style={styles.note}>전 주인의 한 줄: {product.ownerNote}</Text>
        )}
        {product.description && (
          <Text style={styles.text}>{product.description}</Text>
        )}
        <Photos
          urls={product.imageUrls ?? []}
          label={`${product.sellerNickname}님의 상품 사진`}
        />
        <AddToCart productId={product.id} title={book.title} />
      </Row>
    ))}
  </>
);

// 판매자의 다른 책, 상품 질문, 신고 (FR-SC-09, FR-MK-18, FR-MK-12)
function ProductLinks({ product }: { product: MemberProduct }) {
  const navigation = useNavigation();
  const { user } = useSession();
  const { id: productId, sellerId } = product;
  const name = `${product.sellerNickname}님의 중고 ${won(product.price)}`;
  return (
    <View style={styles.links}>
      <LinkText
        label={`${name} 질문 ${product.questionCount}개 보기`}
        onPress={() => navigation.navigate('Questions', { productId })}
      >
        {`질문 ${product.questionCount}개`}
      </LinkText>
      <LinkText
        label={`${product.sellerNickname}님의 다른 책 보기`}
        onPress={() => navigation.navigate('Seller', { id: sellerId })}
      >
        판매자의 다른 책
      </LinkText>
      {user?.id !== sellerId && (
        <LinkText
          label={`${name} 신고`}
          onPress={() => navigation.navigate('Report', { productId, name })}
        >
          신고
        </LinkText>
      )}
    </View>
  );
}

type RowProps = {
  price: number;
  note?: string;
  children: ReactNode;
  // 가격 아래까지 넓게 쓰는 부분
  footer?: ReactNode;
};

const Row = ({ price, note, children, footer }: RowProps) => (
  <View style={styles.row}>
    <View style={styles.rowTop}>
      <View style={styles.rowText}>{children}</View>
      <View style={styles.rowPrice}>
        <Text style={styles.price}>{won(price)}</Text>
        {note && <Text style={styles.sub}>{note}</Text>}
      </View>
    </View>
    {footer}
  </View>
);

type ReviewsProps = { bookId: number; onChanged: () => void };

function Reviews({ bookId, onChanged }: ReviewsProps) {
  const { items, hasMore, loading, error, reload, loadMore } = usePages<Review>(
    `/api/books/${bookId}/reviews`,
    'reviews',
  );
  return (
    <View style={styles.section}>
      <Heading>리뷰</Heading>
      <MyReview
        bookId={bookId}
        onChanged={() => {
          reload();
          onChanged();
        }}
      />
      {items.map(review => (
        <View key={review.id} style={styles.review}>
          <Text
            accessibilityLabel={`5점 만점에 ${review.rating}점`}
            style={styles.stars}
          >
            {'★'.repeat(review.rating)}
            {'☆'.repeat(5 - review.rating)}
          </Text>
          <Text style={styles.sub}>
            {review.nickname} · {formatDate(review.createdAt)}
          </Text>
          <Text style={styles.long}>{review.content}</Text>
          <Photos
            urls={review.imageUrls}
            label={`${review.nickname}님이 올린 사진`}
          />
        </View>
      ))}
      {!loading && !error && items.length === 0 && (
        <Text style={styles.sub}>아직 리뷰가 없습니다.</Text>
      )}
      {loading && <Loading />}
      {error && (
        <LoadError
          message={error}
          onRetry={items.length > 0 ? loadMore : reload}
        />
      )}
      {!loading && !error && hasMore && (
        <Button title="리뷰 더 보기" kind="line" onPress={loadMore} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 32 },
  top: { flexDirection: 'row', gap: 16 },
  cover: { width: 120 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  long: { fontSize: 16, lineHeight: 26, color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
  section: { gap: 12 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    gap: 4,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  tabOn: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  tabText: { fontSize: 13, color: colors.text },
  tabTextOn: { fontWeight: '700', color: colors.green },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
  best: { fontSize: 12, fontWeight: '700', color: colors.green },
  soldOut: { fontSize: 15, color: colors.red },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 14 },
  rowTop: { flexDirection: 'row', gap: 12 },
  row: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowText: { flex: 1, gap: 4 },
  rowPrice: { alignItems: 'flex-end' },
  note: { fontSize: 15, lineHeight: 22, color: colors.green },
  review: {
    gap: 4,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  stars: { fontSize: 16, color: colors.green },
});
