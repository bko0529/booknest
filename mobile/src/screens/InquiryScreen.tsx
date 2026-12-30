import { type StaticScreenProps, useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { Photos } from '../components/Photos';
import {
  Button,
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { deleteJson } from '../lib/api';
import { formatDate } from '../lib/format';
import { inquiryStatuses, supportCategories } from '../lib/labels';
import type { Inquiry } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

export const InquiryScreen = ({ route }: Props) => (
  <LoginRequired>
    <InquiryDetail id={route.params.id} />
  </LoginRequired>
);

// 문의 내용과 답변. 답변을 기다리는 동안에만 고치거나 지울 수 있다 (FR-CS-03).
function InquiryDetail({ id }: { id: number }) {
  const navigation = useNavigation();
  const path = `/api/inquiries/${id}`;
  const { data: inquiry, error, reload } = useLoad<Inquiry>(path);
  useReturn(reload);
  const [pending, setPending] = useState(false);
  const [removeError, setRemoveError] = useState<string>();

  const ask = () =>
    Alert.alert(
      '문의를 삭제할까요?',
      '사진도 함께 지워지고 되돌릴 수 없습니다.',
      [
        { text: '아니요', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: remove },
      ],
    );

  async function remove() {
    setRemoveError(undefined);
    setPending(true);
    const result = await deleteJson(path);
    setPending(false);
    if (result.ok) return navigation.goBack();
    setRemoveError(result.error.message);
    // 그사이 답변이 등록됐으면 답변을 보여준다.
    reload();
  }

  if (!inquiry) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      {error && <LoadError message={error} onRetry={reload} />}
      <Text style={styles.status}>{inquiryStatuses[inquiry.status]}</Text>
      <Heading>{inquiry.title}</Heading>
      <Lines rows={rowsOf(inquiry)} />
      <TargetLink target={inquiry.target} />
      <Text style={styles.text}>{inquiry.content}</Text>
      <Photos urls={inquiry.imageUrls} label="문의 사진" />
      {inquiry.answer !== null && (
        <View style={styles.answer}>
          <Heading>북네스트 답변</Heading>
          <Text style={styles.sub}>{formatDate(inquiry.answeredAt!)}</Text>
          <Text style={styles.text}>{inquiry.answer}</Text>
        </View>
      )}
      {inquiry.status === 'WAITING' && (
        <>
          <Button
            title="문의 수정"
            kind="line"
            disabled={pending}
            onPress={() => navigation.navigate('EditInquiry', { id })}
          />
          <Button
            title={pending ? '삭제하는 중...' : '문의 삭제'}
            kind="danger"
            disabled={pending}
            onPress={ask}
          />
        </>
      )}
      <ErrorText>{removeError}</ErrorText>
    </FormScreen>
  );
}

function rowsOf({ category, createdAt, target }: Inquiry) {
  const rows: [string, string][] = [
    ['유형', supportCategories[category]],
    ['등록일', formatDate(createdAt)],
  ];
  if (target?.kind === 'ORDER_ITEM') {
    rows.push([
      target.bought ? '첨부한 주문' : '첨부한 판매',
      `${target.title} (주문번호 ${target.orderNo})`,
    ]);
  }
  if (target?.kind === 'BUYBACK') {
    rows.push([
      '첨부한 매입 신청',
      `${target.title} (신청번호 ${target.requestNo})`,
    ]);
  }
  return rows;
}

// 판 책의 주문은 구매 회원의 것이라서 열 수 없다.
function TargetLink({ target }: { target: Inquiry['target'] }) {
  const navigation = useNavigation();
  if (!target || (target.kind === 'ORDER_ITEM' && !target.bought)) return null;
  return (
    <LinkText
      onPress={() =>
        target.kind === 'BUYBACK'
          ? navigation.navigate('Buyback', { id: target.id })
          : navigation.navigate('Order', { id: target.orderId })
      }
    >
      첨부한 내역 보기
    </LinkText>
  );
}

const styles = StyleSheet.create({
  status: { fontSize: 15, fontWeight: '700', color: colors.green },
  text: { fontSize: 15, lineHeight: 24, color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
  answer: {
    gap: 8,
    padding: 16,
    borderRadius: 8,
    backgroundColor: colors.soft,
  },
});
