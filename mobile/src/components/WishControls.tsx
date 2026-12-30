import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { deleteJson, postJson, putJson } from '../lib/api';
import { won } from '../lib/format';
import { useSession } from '../lib/session';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';
import { Button, ErrorText, Field, Heading, LinkText } from './ui';

type Book = { id: number; title: string; listPrice: number };
type Wish = { wished: boolean; targetPrice: number | null };

// 도서 상세의 관심 도서 버튼 (FR-SC-07). 비회원이 누르면 로그인 화면으로 보낸다.
export function BookWish({ book }: { book: Book }) {
  const navigation = useNavigation();
  const { user } = useSession();
  return user ? (
    <MyWish key={user.id} book={book} />
  ) : (
    <Button
      title="♡ 관심 도서 등록"
      kind="line"
      onPress={() => navigation.navigate('Login')}
    />
  );
}

function MyWish({ book }: { book: Book }) {
  const { data, error, reload } = useLoad<Wish>(`/api/wishlists/${book.id}`);
  if (data) return <WishControls book={book} wish={data} onChanged={reload} />;
  return error ? (
    <LinkText onPress={reload}>관심 도서 여부 다시 확인하기</LinkText>
  ) : null;
}

type Props = { book: Book; wish: Wish; onChanged: () => void };

// 관심 도서를 등록하거나 해제하고, 등록한 책은 희망 가격을 정한다 (FR-SC-07, FR-SC-11).
export function WishControls({ book, wish, onChanged }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const { wished, targetPrice } = wish;

  async function toggle() {
    setError(undefined);
    setPending(true);
    const result = wished
      ? await deleteJson(`/api/wishlists/${book.id}`)
      : await postJson('/api/wishlists', { bookId: book.id });
    setPending(false);
    if (result.ok) onChanged();
    else setError(result.error.message);
  }

  return (
    <View style={styles.controls}>
      <Button
        title={wished ? '♥ 관심 도서 해제' : '♡ 관심 도서 등록'}
        label={`${book.title} 관심 도서 ${wished ? '해제' : '등록'}`}
        kind="line"
        disabled={pending}
        onPress={toggle}
      />
      <ErrorText>{error}</ErrorText>
      {wished && (
        <>
          {targetPrice !== null && (
            <Text style={styles.text}>희망 가격 {won(targetPrice)}</Text>
          )}
          <LinkText
            label={`${book.title} 희망 가격 ${
              targetPrice === null ? '정하기' : '바꾸기'
            }`}
            onPress={() => setOpen(true)}
          >
            {targetPrice === null ? '희망 가격 정하기' : '희망 가격 바꾸기'}
          </LinkText>
        </>
      )}
      {open && (
        <TargetPriceWindow
          book={book}
          targetPrice={targetPrice}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </View>
  );
}

type WindowProps = {
  book: Book;
  targetPrice: number | null;
  onClose: () => void;
  onSaved: () => void;
};

function TargetPriceWindow({
  book,
  targetPrice,
  onClose,
  onSaved,
}: WindowProps) {
  const [value, setValue] = useState(targetPrice ? String(targetPrice) : '');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save(price: number | null) {
    setError(undefined);
    setPending(true);
    const result = await putJson(`/api/wishlists/${book.id}/target-price`, {
      targetPrice: price,
    });
    setPending(false);
    if (result.ok) onSaved();
    else setError(result.error.message);
  }

  // 서버도 같은 규칙으로 다시 검사한다.
  function submit() {
    const price = Number(value);
    if (!/^\d+$/.test(value) || price === 0 || price % 100 !== 0) {
      return setError('희망 가격을 100원 단위로 입력해 주세요.');
    }
    if (price > book.listPrice) {
      return setError(
        `희망 가격은 정가(${won(book.listPrice)})보다 높을 수 없습니다.`,
      );
    }
    save(price);
  }

  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!pending) onClose();
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.back}
      >
        <View accessibilityViewIsModal style={styles.window}>
          <Heading>희망 가격</Heading>
          <Text style={styles.sub}>{book.title}</Text>
          <Text style={styles.text}>
            이 가격 이하의 상품이 나오면 알려 드립니다. 배송비를 뺀 판매가와
            비교합니다. 희망 가격을 정하면 그보다 비싼 중고 상품의 등록은 알리지
            않습니다.
          </Text>
          <Field
            label="희망 가격 (원)"
            hint={`정가 ${won(book.listPrice)} 이하, 100원 단위`}
            value={value}
            error={error}
            onChangeText={next => {
              setValue(next.trim());
              setError(undefined);
            }}
            keyboardType="number-pad"
            maxLength={8}
          />
          <View style={styles.buttons}>
            <View style={styles.button}>
              <Button
                title="닫기"
                kind="line"
                disabled={pending}
                onPress={onClose}
              />
            </View>
            <View style={styles.button}>
              <Button
                title={pending ? '저장하는 중...' : '저장'}
                disabled={pending}
                onPress={submit}
              />
            </View>
          </View>
          {targetPrice !== null && (
            <LinkText disabled={pending} onPress={() => save(null)}>
              희망 가격 지우기
            </LinkText>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  controls: { gap: 8, alignItems: 'flex-start' },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  back: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  window: {
    gap: 12,
    padding: 20,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1 },
});
