import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { LoginRequired } from '../components/LoginRequired';
import { NoteForm } from '../components/NoteForm';
import { ReadingForm } from '../components/ReadingForm';
import {
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { deleteJson } from '../lib/api';
import { canMakeCard } from '../lib/card';
import { formatDate } from '../lib/format';
import type { ReadingNote, ShelfDetail } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ bookId: number }>;

export const ShelfBookScreen = ({ route }: Props) => (
  <LoginRequired>
    <ShelfBook bookId={route.params.bookId} />
  </LoginRequired>
);

// 책장에 담은 책의 읽은 상태와 독서 기록 (FR-RD-01)
function ShelfBook({ bookId }: { bookId: number }) {
  const {
    data: item,
    error,
    reload,
  } = useLoad<ShelfDetail>(`/api/bookshelf-items/${bookId}`);
  if (!item) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      <BookInfo item={item} />
      <Heading>읽은 상태</Heading>
      <ReadingForm item={item} onSaved={reload} />
      <Heading>기록 쓰기</Heading>
      <NoteForm bookId={bookId} onSaved={reload} />
      <Heading>{`쓴 기록 ${item.notes.length.toLocaleString(
        'ko-KR',
      )}개`}</Heading>
      <ErrorText>{error}</ErrorText>
      {item.notes.length === 0 && (
        <Text style={styles.text}>
          아직 기록이 없습니다. 마음에 든 문장이나 감상을 남겨 보세요.
        </Text>
      )}
      {item.notes.map(note => (
        <NoteItem key={note.id} item={item} note={note} onChanged={reload} />
      ))}
    </FormScreen>
  );
}

function BookInfo({ item }: { item: ShelfDetail }) {
  const navigation = useNavigation();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const count = item.notes.length;

  const ask = () =>
    Alert.alert(
      `「${item.title}」 책을 책장에서 뺄까요?`,
      `${
        count > 0
          ? `독서 기록 ${count}개도 함께 삭제되고`
          : '이 책에 쓴 독서 기록도 함께 삭제되고'
      } 되돌릴 수 없습니다.`,
      [
        { text: '아니요', style: 'cancel' },
        { text: '책장에서 빼기', style: 'destructive', onPress: remove },
      ],
    );

  async function remove() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/bookshelf-items/${item.bookId}`);
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    navigation.dispatch(StackActions.popTo('Bookshelf'));
  }

  return (
    <View style={styles.book}>
      <View style={styles.cover}>
        <BookCover url={item.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.sub}>{item.author}</Text>
        <LinkText
          onPress={() => navigation.navigate('Book', { id: item.bookId })}
        >
          도서 상세 보기
        </LinkText>
        {item.status === 'DONE' && (
          <LinkText
            onPress={() =>
              navigation.navigate('SellCompare', { isbn: item.isbn })
            }
          >
            다 읽은 책 팔기 (가격 비교)
          </LinkText>
        )}
        <LinkText disabled={pending} onPress={ask}>
          책장에서 빼기
        </LinkText>
        <ErrorText>{error}</ErrorText>
      </View>
    </View>
  );
}

type NoteProps = {
  item: ShelfDetail;
  note: ReadingNote;
  onChanged: () => void;
};

function NoteItem({ item, note, onChanged }: NoteProps) {
  const navigation = useNavigation();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const { sentence, page, thought } = note;
  const name = `${formatDate(note.createdAt)}에 쓴 기록`;

  const ask = () =>
    Alert.alert('이 기록을 삭제할까요?', '되돌릴 수 없습니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: remove },
    ]);

  async function remove() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/reading-notes/${note.id}`);
    setPending(false);
    if (result.ok) onChanged();
    else setError(result.error.message);
  }

  if (editing) {
    return (
      <View style={styles.note}>
        <NoteForm
          bookId={item.bookId}
          note={note}
          onSaved={() => {
            setEditing(false);
            onChanged();
          }}
          onClose={() => setEditing(false)}
        />
      </View>
    );
  }
  return (
    <View style={styles.note}>
      {sentence && (
        <View style={styles.quote}>
          <Text style={styles.sentence}>{sentence}</Text>
          {page !== null && (
            <Text style={styles.sub}>{page.toLocaleString('ko-KR')}쪽</Text>
          )}
        </View>
      )}
      {thought && <Text style={styles.text}>{thought}</Text>}
      <Text style={styles.sub}>{formatDate(note.createdAt)}</Text>
      <View style={styles.actions}>
        {canMakeCard(sentence) && (
          <LinkText
            label={`${name}으로 문장 카드 만들기`}
            onPress={() =>
              navigation.navigate('SentenceCard', {
                sentence,
                title: item.title,
                author: item.author,
              })
            }
          >
            문장 카드 만들기
          </LinkText>
        )}
        <LinkText
          label={`${name} 수정`}
          disabled={pending}
          onPress={() => setEditing(true)}
        >
          수정
        </LinkText>
        <LinkText label={`${name} 삭제`} disabled={pending} onPress={ask}>
          삭제
        </LinkText>
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  book: { flexDirection: 'row', gap: 12 },
  cover: { width: 88 },
  info: { flex: 1, gap: 8, alignItems: 'flex-start' },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  note: {
    gap: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  quote: {
    gap: 4,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.green,
  },
  sentence: { fontSize: 16, lineHeight: 24, color: colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
});
