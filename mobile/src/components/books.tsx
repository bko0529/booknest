import { useNavigation } from '@react-navigation/native';
import { type ReactNode, useState } from 'react';
import {
  Image,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { getImageUrl } from '../lib/api';
import { won } from '../lib/format';
import type { BookCard } from '../lib/types';
import { colors } from '../theme';

// 제목이 바로 옆에 나오므로 표지는 화면 낭독기가 읽지 않게 한다.
export function BookCover({ url }: { url: string | null }) {
  const uri = getImageUrl(url);
  // 표지를 받지 못한 주소. 다른 표지로 바뀌면 다시 시도한다.
  const [failed, setFailed] = useState<string>();
  if (!uri || failed === uri) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.cover, styles.noCover]}
      >
        <Text style={styles.sub}>표지 없음</Text>
      </View>
    );
  }
  return (
    <Image
      accessible={false}
      source={{ uri }}
      onError={() => setFailed(uri)}
      style={styles.cover}
    />
  );
}

type Props = {
  bookId: number;
  title: string;
  author?: string;
  coverUrl: string | null;
  rank?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

// 홈, 검색 결과, 판매자 페이지에서 책 한 권을 보여주는 칸. 누르면 도서 상세로 간다.
export function BookItem({
  bookId,
  title,
  author,
  coverUrl,
  rank,
  style,
  children,
}: Props) {
  const navigation = useNavigation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate('Book', { id: bookId })}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      <BookCover url={coverUrl} />
      <Text numberOfLines={2} style={styles.title}>
        {rank && <Text style={styles.rank}>{rank} </Text>}
        {title}
      </Text>
      {author && (
        <Text numberOfLines={1} style={styles.sub}>
          {author}
        </Text>
      )}
      {children}
    </Pressable>
  );
}

export const Prices = ({ book }: { book: BookCard }) => (
  <>
    {book.newPrice !== null && (
      <Text style={styles.price}>
        새 책 {won(book.newPrice)}
        {book.newStatus === 'SOLD_OUT' && (
          <Text style={styles.soldOut}> 품절</Text>
        )}
      </Text>
    )}
    {book.usedLowestPrice !== null && (
      <Text style={styles.price}>중고 {won(book.usedLowestPrice)}부터</Text>
    )}
  </>
);

const styles = StyleSheet.create({
  cover: {
    width: '100%',
    aspectRatio: 2 / 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.soft,
  },
  noCover: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  title: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  rank: { color: colors.green },
  sub: { fontSize: 13, color: colors.subText },
  price: { fontSize: 14, color: colors.text },
  soldOut: { color: colors.red },
});
