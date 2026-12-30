import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { BookPicker } from '../components/BookPicker';
import { BookCover } from '../components/books';
import { LoginRequired } from '../components/LoginRequired';
import { ShelfPhoto } from '../components/ShelfPhoto';
import {
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { deleteJson, postJson } from '../lib/api';
import { won } from '../lib/format';
import type { ListingDraft } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

export const DraftsScreen = () => (
  <LoginRequired>
    <Drafts />
  </LoginRequired>
);

const notify = (title: string, message: string) =>
  Alert.alert(title, message, [{ text: '확인' }]);

// 팔 책을 모아 두고 한 권씩 판매 등록한다 (FR-MK-22). 판매 등록을 마친 책은 서버가 목록에서 뺀다.
function Drafts() {
  const {
    data,
    error: loadError,
    reload,
  } = useLoad<{ books: ListingDraft[] }>('/api/listing-drafts');
  const [pending, setPending] = useState(false);

  // 어디까지 내려 봤든 결과가 보이게 창으로 알린다.
  async function add(isbns: string[]): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    const result = await postJson<{ added: number }>('/api/listing-drafts', {
      isbns,
    });
    setPending(false);
    if (!result.ok) {
      notify('담지 못했습니다', result.error.message);
      return false;
    }
    const { added } = result.data;
    notify(
      '판매 준비 목록',
      added > 0
        ? `${added}권을 판매 준비 목록에 담았습니다.`
        : '이미 판매 준비 목록에 있는 책입니다.',
    );
    reload();
    return true;
  }

  return (
    <FormScreen>
      <Text style={styles.sub}>
        팔 책을 목록에 모아 두고 한 권씩 판매 정보를 입력하세요. 판매 등록을
        마친 책은 목록에서 빠집니다.
      </Text>
      <Heading>책장 사진으로 찾기</Heading>
      <ShelfPhoto disabled={pending} onAdd={add} />
      <Heading>직접 찾아서 담기</Heading>
      <BookPicker
        label="담을 책 찾기 (ISBN 또는 제목). 찾은 책을 누르면 담깁니다."
        onSelect={({ isbn }) => add([isbn])}
      />
      <Heading>
        {data ? `판매 준비 목록 ${data.books.length}권` : '판매 준비 목록'}
      </Heading>
      {loadError && <LoadError message={loadError} onRetry={reload} />}
      {!data && !loadError && <Loading />}
      {data?.books.length === 0 && (
        <Text style={styles.sub}>아직 담은 책이 없습니다.</Text>
      )}
      {data?.books.map(book => (
        <DraftRow key={book.bookId} book={book} onRemoved={reload} />
      ))}
    </FormScreen>
  );
}

type RowProps = { book: ListingDraft; onRemoved: () => void };

function DraftRow({ book, onRemoved }: RowProps) {
  const navigation = useNavigation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function remove() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/listing-drafts/${book.bookId}`);
    setPending(false);
    if (!result.ok) setError(result.error.message);
    onRemoved();
  }

  return (
    <View style={styles.row}>
      <View style={styles.cover}>
        <BookCover url={book.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text style={styles.title}>{book.title}</Text>
        <Text style={styles.sub}>
          {book.author} · {book.publisher}
        </Text>
        <Text style={styles.sub}>정가 {won(book.listPrice)}</Text>
        <View style={styles.actions}>
          <LinkText
            label={`${book.title} 판매 정보 입력하기`}
            onPress={() =>
              navigation.navigate('NewProduct', { chosen: { book } })
            }
          >
            판매 정보 입력하기
          </LinkText>
          <LinkText
            label={`${book.title} 목록에서 빼기`}
            disabled={pending}
            onPress={remove}
          >
            빼기
          </LinkText>
        </View>
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 6 },
});
