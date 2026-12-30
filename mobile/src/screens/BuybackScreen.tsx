import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { BookCover } from '../components/books';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  Chips,
  ErrorText,
  FormScreen,
  Heading,
  LinkText,
  LoadError,
  Loading,
} from '../components/ui';
import { postJson } from '../lib/api';
import { formatDate, won } from '../lib/format';
import {
  buybackStatuses,
  grades,
  judgedGrades,
  payoutMethods,
} from '../lib/labels';
import type { BuybackDetail } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

const RETURN_FEE = 2_500;

type Props = StaticScreenProps<{ id: number }>;

export const BuybackScreen = ({ route }: Props) => (
  <LoginRequired>
    <Buyback id={route.params.id} />
  </LoginRequired>
);

function Buyback({ id }: { id: number }) {
  const navigation = useNavigation();
  const {
    data: request,
    error,
    reload,
  } = useLoad<BuybackDetail>(`/api/buyback-requests/${id}`);
  useReturn(reload);
  if (!request) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  const guide = guideOf(request);
  return (
    <FormScreen>
      {error && <LoadError message={error} onRetry={reload} />}
      <Text style={styles.status}>{buybackStatuses[request.status]}</Text>
      {guide && <Text style={styles.text}>{guide}</Text>}
      <Lines rows={rowsOf(request)} />
      {request.payout?.status === 'HOLD' && (
        <LinkText onPress={() => navigation.navigate('SettlementAccount')}>
          정산 계좌 확인하기
        </LinkText>
      )}
      <Heading>신청한 책 ({request.items.length}권)</Heading>
      {request.items.map(item => (
        <Item key={item.id} item={item} />
      ))}
      {request.canReply && <ReplyForm request={request} onChanged={reload} />}
      {request.status === 'PICKUP_WAIT' && (
        <CancelButton id={request.id} onCanceled={reload} />
      )}
    </FormScreen>
  );
}

function guideOf(request: BuybackDetail): string | undefined {
  const { status, canReply, replyDeadline, payout, payoutAmount } = request;
  switch (status) {
    case 'PICKUP_WAIT':
      return '택배 기사가 책을 가지러 갑니다. 책을 상자에 담아 준비해 주세요.';
    case 'PICKED_UP':
      return '책을 가져왔습니다. 도착하면 검수를 시작합니다.';
    case 'INSPECTING':
      return '책의 상태를 검수하고 있습니다.';
    case 'REPLY_WAIT':
      return canReply
        ? `신청한 등급과 다른 책이 있습니다. ${formatDate(
            replyDeadline!,
          )}까지 확인해 주세요. 답이 없으면 매입가가 바뀐 책을 반송합니다.`
        : '응답 기한이 지났습니다. 매입가가 바뀐 책은 반송합니다.';
    case 'CONFIRMED':
      return payout?.status === 'HOLD'
        ? '계좌로 보내지 못해 다시 보낼 예정입니다. 정산 계좌를 확인해 주세요.'
        : '매입이 확정되어 정산 계좌로 보낼 예정입니다.';
    case 'COMPLETED':
      return payoutAmount === 0
        ? '반송 배송비를 빼면 드릴 매입 대금이 없습니다.'
        : undefined;
    case 'RETURNED':
      return '신청한 책을 모두 반송합니다. 반송 배송비는 받지 않습니다.';
  }
}

function rowsOf(request: BuybackDetail): [string, string][] {
  const { finalAmount, returnFee, payoutAmount, payout } = request;
  const expected = request.items.reduce(
    (sum, { expectedPrice }) => sum + expectedPrice,
    0,
  );
  const rows: [string, string][] = [
    ['신청번호', request.requestNo],
    ['신청일', formatDate(request.createdAt)],
    ['정산 방법', payoutMethods[request.payoutMethod]],
    ['수거 주소', request.pickupAddress],
    ['수거 접수번호', request.pickupNo ?? '-'],
    ['예상 매입가', won(expected)],
  ];
  if (finalAmount !== null) rows.push(['매입 금액', won(finalAmount)]);
  if (returnFee > 0) rows.push(['반송 배송비', `-${won(returnFee)}`]);
  if (payoutAmount !== null && request.status !== 'RETURNED') {
    rows.push(
      request.payoutMethod === 'POINT'
        ? ['받은 적립금', `${won(payoutAmount)} (110%)`]
        : ['계좌 입금액', won(payoutAmount)],
    );
  }
  if (payout) {
    rows.push([
      payout.status === 'DONE' ? '입금일' : '입금 예정일',
      payout.date.replaceAll('-', '. '),
    ]);
  }
  return rows;
}

const Item = ({ item }: { item: BuybackDetail['items'][number] }) => (
  <View style={styles.item}>
    <View style={styles.cover}>
      <BookCover url={item.coverUrl} />
    </View>
    <View style={styles.info}>
      <Text style={styles.title}>{item.title}</Text>
      <Text style={styles.sub}>
        신청 등급 {grades[item.requestedGrade]} · 예상 매입가{' '}
        {won(item.expectedPrice)}
      </Text>
      {item.judgedGrade && (
        <Text style={styles.text}>
          판정 등급 {judgedGrades[item.judgedGrade]}
          {item.finalPrice !== null && ` · 매입가 ${won(item.finalPrice)}`}
        </Text>
      )}
      {item.judgedGrade && item.decision === 'PENDING' && (
        <Text style={styles.warning}>확인 필요</Text>
      )}
      {item.decision === 'RETURNED' && <Text style={styles.text}>반송</Text>}
    </View>
  </View>
);

type CancelProps = { id: number; onCanceled: () => void };

function CancelButton({ id, onCanceled }: CancelProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const ask = () =>
    Alert.alert('매입 신청을 취소할까요?', '택배 수거도 함께 취소합니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '신청 취소', style: 'destructive', onPress: cancel },
    ]);

  async function cancel() {
    setError(undefined);
    setPending(true);
    const result = await postJson(`/api/buyback-requests/${id}/cancel`, {});
    setPending(false);
    if (result.ok) onCanceled();
    else setError(result.error.message);
  }

  return (
    <>
      <Text style={styles.sub}>책을 수거한 뒤에는 취소할 수 없습니다.</Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title={pending ? '취소하는 중...' : '매입 신청 취소'}
        kind="danger"
        disabled={pending}
        onPress={ask}
      />
    </>
  );
}

type ReplyProps = { request: BuybackDetail; onChanged: () => void };

// 매입가가 낮아진 책마다 동의나 반송을 고른다 (FR-BB-07).
function ReplyForm({ request, onChanged }: ReplyProps) {
  const [accepts, setAccepts] = useState<Record<number, boolean>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const changed = request.items.filter(
    ({ decision }) => decision === 'PENDING',
  );
  const chosen = changed.every(({ id }) => id in accepts);
  const bought = request.items.filter(
    ({ id, decision }) => decision === 'ACCEPTED' || accepts[id],
  );
  // 미리 보여주는 금액이다. 실제 금액은 서버에서 다시 계산한다.
  const amount = bought.reduce((sum, item) => sum + (item.finalPrice ?? 0), 0);
  const fee =
    bought.length < request.items.length ? Math.min(RETURN_FEE, amount) : 0;
  const isPoint = request.payoutMethod === 'POINT';
  const payout = isPoint
    ? Math.floor(((amount - fee) * 11) / 10)
    : amount - fee;

  function ask() {
    if (!chosen) return setError('책마다 동의나 반송을 골라 주세요.');
    setError(undefined);
    Alert.alert('이대로 보낼까요?', '보낸 뒤에는 바꿀 수 없습니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '보내기', onPress: submit },
    ]);
  }

  async function submit() {
    setPending(true);
    const items = changed.map(({ id }) => ({ id, accept: accepts[id] }));
    const result = await postJson(`/api/buyback-requests/${request.id}/reply`, {
      items,
    });
    setPending(false);
    if (!result.ok) setError(result.error.message);
    // 기한이 지났거나 이미 처리했어도 지금 상태를 다시 보여준다.
    onChanged();
  }

  return (
    <>
      <Heading>변경된 매입가 확인</Heading>
      <Text style={styles.sub}>
        반송하는 책이 있으면 배송비 {won(RETURN_FEE)}을 매입 금액에서 한 번만
        뺍니다. 매입 금액이 모자라도 더 받지 않습니다. 매입 불가인 책은
        반송합니다.
      </Text>
      {changed.map(item => (
        <View key={item.id} style={styles.reply}>
          <Text style={styles.text}>
            {won(item.expectedPrice)} → {won(item.finalPrice!)} (판정 등급{' '}
            {judgedGrades[item.judgedGrade!]})
          </Text>
          <Chips
            label={item.title}
            role="radio"
            options={[
              ['yes', `${won(item.finalPrice!)}에 팔기`],
              ['no', '반송 받기'],
            ]}
            selected={
              item.id in accepts ? [accepts[item.id] ? 'yes' : 'no'] : []
            }
            onPress={value => {
              setError(undefined);
              setAccepts(before => ({ ...before, [item.id]: value === 'yes' }));
            }}
          />
        </View>
      ))}
      {chosen && (
        <Text style={styles.title}>
          {bought.length === 0
            ? '모든 책을 반송합니다. 배송비는 받지 않습니다.'
            : `매입 금액 ${won(amount)}${
                fee > 0 ? ` - 반송 배송비 ${won(fee)}` : ''
              } → ${isPoint ? '적립금' : '계좌 입금'} ${won(payout)}`}
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
      <Button
        title={
          pending
            ? '보내는 중...'
            : changed.length === 0
            ? '반송 확인'
            : '선택한 내용 보내기'
        }
        disabled={pending}
        onPress={ask}
      />
    </>
  );
}

const styles = StyleSheet.create({
  status: { fontSize: 18, fontWeight: '700', color: colors.green },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  warning: { fontSize: 15, fontWeight: '600', color: colors.red },
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  reply: {
    gap: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
});
