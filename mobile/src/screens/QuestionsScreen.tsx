import { type StaticScreenProps, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { ListFooter } from '../components/ListFooter';
import {
  Button,
  ErrorText,
  Heading,
  LinkText,
  TextArea,
} from '../components/ui';
import { deleteJson, postJson } from '../lib/api';
import { formatDate, won } from '../lib/format';
import { grades } from '../lib/labels';
import { useSession } from '../lib/session';
import type { AskedProduct, Question } from '../lib/types';
import { usePages } from '../lib/use-load';
import { colors } from '../theme';

const MAX_LENGTH = 300;

type Props = StaticScreenProps<{ productId: number }>;

// 로그인한 회원이 바뀌면 내 질문 표시도 바뀌므로 화면을 새로 시작한다.
export function QuestionsScreen({ route }: Props) {
  const { user } = useSession();
  return <Questions key={user?.id} productId={route.params.productId} />;
}

// 회원 중고 상품의 질문과 답변. 비회원도 볼 수 있다 (FR-MK-18).
function Questions({ productId }: { productId: number }) {
  const { user } = useSession();
  const pages = usePages<Question, { product: AskedProduct }>(
    `/api/products/${productId}/questions`,
    'questions',
  );
  const { data, items, total, reload } = pages;
  const isSeller = user !== null && user?.id === data?.product.sellerId;
  return (
    <FlatList
      data={items}
      keyExtractor={({ id }) => String(id)}
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        data && (
          <View style={styles.header}>
            <Product product={data.product} />
            {!isSeller && <Ask product={data.product} onSaved={reload} />}
            <Heading>질문 {total.toLocaleString('ko-KR')}개</Heading>
          </View>
        )
      }
      renderItem={({ item }) => (
        <QuestionRow question={item} isSeller={isSeller} onChanged={reload} />
      )}
      ListFooterComponent={
        <ListFooter
          pages={pages}
          empty="아직 질문이 없습니다."
          more="질문 더 보기"
        />
      }
    />
  );
}

function Product({ product }: { product: AskedProduct }) {
  const navigation = useNavigation();
  return (
    <View style={styles.product}>
      <View style={styles.cover}>
        <BookCover url={product.coverUrl} />
      </View>
      <View style={styles.info}>
        <Text
          accessibilityRole="link"
          onPress={() => navigation.navigate('Book', { id: product.bookId })}
          style={styles.title}
        >
          {product.title}
        </Text>
        <Text style={styles.sub}>
          {product.sellerNickname}님의 중고 · 등급 {grades[product.grade]}
        </Text>
        <Text style={styles.title}>{won(product.price)}</Text>
        <Text style={styles.sub}>
          {product.shippingFee > 0
            ? `배송비 ${won(product.shippingFee)}`
            : '무료 배송'}
        </Text>
      </View>
    </View>
  );
}

type AskProps = { product: AskedProduct; onSaved: () => void };

// 다른 회원의 판매 중 상품에만 질문할 수 있다. 서버도 다시 확인한다.
function Ask({ product, onSaved }: AskProps) {
  const navigation = useNavigation();
  const { user } = useSession();
  if (product.status !== 'ON_SALE') {
    return (
      <Text style={styles.text}>
        판매가 끝났거나 결제 중인 상품이라 질문할 수 없습니다.
      </Text>
    );
  }
  if (!user) {
    return (
      <Button
        title="로그인하고 질문하기"
        kind="line"
        onPress={() => navigation.navigate('Login')}
      />
    );
  }
  return (
    <WriteForm
      name="질문"
      label="판매 회원에게 질문하기"
      send={question =>
        postJson(`/api/products/${product.id}/questions`, { question })
      }
      onSaved={onSaved}
    />
  );
}

type FormProps = {
  name: '질문' | '답변';
  label: string;
  send: (text: string) => ReturnType<typeof postJson>;
  onSaved: () => void;
};

function WriteForm({ name, label, send, onSaved }: FormProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    const result = await send(value);
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    setValue('');
    onSaved();
  }

  function submit() {
    setError(undefined);
    if (!value.trim()) return setError(`${name}을 입력해 주세요.`);
    if (name === '질문') return save();
    Alert.alert(
      '답변을 등록할까요?',
      '답변은 한 번만 등록할 수 있고 고칠 수 없습니다.',
      [
        { text: '아니요', style: 'cancel' },
        { text: '등록', onPress: save },
      ],
    );
  }

  return (
    <View style={styles.form}>
      <TextArea
        label={label}
        hint={`모든 사람에게 보입니다. 전화번호, 계좌번호, 웹 주소는 적을 수 없습니다. ${value.length} / ${MAX_LENGTH}자`}
        value={value}
        error={error}
        maxLength={MAX_LENGTH}
        onChangeText={text => {
          setValue(text);
          setError(undefined);
        }}
      />
      <Button
        title={pending ? '등록하는 중...' : `${name} 등록`}
        disabled={pending}
        onPress={submit}
      />
    </View>
  );
}

type RowProps = {
  question: Question;
  isSeller: boolean;
  onChanged: () => void;
};

function QuestionRow({ question, isSeller, onChanged }: RowProps) {
  const { id, answer, answeredAt, isMine } = question;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const ask = () =>
    Alert.alert('질문을 삭제할까요?', '되돌릴 수 없습니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: remove },
    ]);

  async function remove() {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/product-questions/${id}`);
    setPending(false);
    if (result.ok) onChanged();
    else setError(result.error.message);
  }

  return (
    <View style={styles.row}>
      <Text style={styles.sub}>
        {question.nickname} · {formatDate(question.createdAt)}
        {isMine && ' · 내 질문'}
      </Text>
      <Text style={styles.text}>{question.question}</Text>
      {answer !== null ? (
        <View style={styles.answer}>
          <Text style={styles.sub}>
            판매자 답변{answeredAt && ` · ${formatDate(answeredAt)}`}
          </Text>
          <Text style={styles.text}>{answer}</Text>
        </View>
      ) : (
        <Text style={styles.sub}>답변을 기다리고 있습니다.</Text>
      )}
      {isSeller && answer === null && (
        <WriteForm
          name="답변"
          label="답변하기"
          send={text =>
            postJson(`/api/product-questions/${id}/answer`, { answer: text })
          }
          onSaved={onChanged}
        />
      )}
      {isMine && answer === null && (
        <View style={styles.remove}>
          <LinkText disabled={pending} onPress={ask}>
            질문 삭제
          </LinkText>
        </View>
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 20, marginBottom: 4 },
  product: { flexDirection: 'row', gap: 12 },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  form: { gap: 12 },
  row: {
    gap: 6,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  answer: {
    gap: 4,
    marginTop: 4,
    padding: 12,
    borderRadius: 8,
    backgroundColor: colors.greenSoft,
  },
  remove: { flexDirection: 'row', marginTop: 4 },
});
