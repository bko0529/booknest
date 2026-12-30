import type { StaticScreenProps } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { PhotoInput } from '../components/PhotoInput';
import { Photos } from '../components/Photos';
import {
  checkTracking,
  noTracking,
  type TrackingErrors,
  TrackingFields,
} from '../components/TrackingFields';
import {
  Button,
  ErrorText,
  FormScreen,
  Heading,
  LoadError,
  Loading,
  TextArea,
} from '../components/ui';
import { postForm, postJson } from '../lib/api';
import { formatDate, won } from '../lib/format';
import { disputeReasons, disputeStatuses, grades } from '../lib/labels';
import { type Photo, toForm } from '../lib/photos';
import type { Dispute as DisputeDetail } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

export const DisputeScreen = ({ route }: Props) => (
  <LoginRequired>
    <Dispute id={route.params.id} />
  </LoginRequired>
);

// 신고한 구매 회원과 판매 회원이 함께 보는 화면 (FR-MK-08 ~ FR-MK-10)
function Dispute({ id }: { id: number }) {
  const {
    data: dispute,
    error,
    reload,
  } = useLoad<DisputeDetail>(`/api/disputes/${id}`);
  useReturn(reload);
  if (!dispute) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      {error && <LoadError message={error} onRetry={reload} />}
      <Text style={styles.status}>{disputeStatuses[dispute.status]}</Text>
      <Text style={styles.guide}>{guideOf(dispute)}</Text>
      <Lines rows={rowsOf(dispute)} />
      <Heading>신고 내용</Heading>
      <Text style={styles.text}>{dispute.detail}</Text>
      <Photos urls={dispute.imageUrls} label="구매 회원이 올린 사진" />
      <Heading>소명 내용</Heading>
      <Text style={dispute.reply ? styles.text : styles.sub}>
        {dispute.reply ??
          (dispute.status === 'REPLY_WAIT'
            ? `${formatDate(
                dispute.replyDeadline,
              )}까지 판매 회원의 소명을 기다립니다.`
            : '소명 없음')}
      </Text>
      <Photos urls={dispute.replyImageUrls} label="판매 회원이 올린 사진" />
      {dispute.canReply && <ReplyForm id={id} onSaved={reload} />}
      {dispute.canSendBack && <SendBackForm id={id} onSaved={reload} />}
    </FormScreen>
  );
}

function rowsOf(dispute: DisputeDetail): [string, string][] {
  const { returnTrackingNo, returnDeadline, closedAt, refundAmount } = dispute;
  const rows: [string, string][] = [
    ['상품', `${dispute.title} (등급 ${grades[dispute.grade]})`],
    ['판매 금액', won(dispute.amount)],
    ['주문번호', dispute.orderNo],
    ['신고일', formatDate(dispute.openedAt)],
    ['분쟁 사유', disputeReasons[dispute.reason]],
  ];
  if (returnTrackingNo) {
    rows.push(['반송 송장', `${dispute.returnCarrier} ${returnTrackingNo}`]);
  } else if (returnDeadline) {
    rows.push(['반송 기한', formatDate(returnDeadline)]);
  }
  if (closedAt) rows.push(['처리일', formatDate(closedAt)]);
  if (refundAmount !== null) {
    rows.push(['환불 금액', won(refundAmount)]);
    rows.push(['돌려받은 적립금', won(dispute.refundPoint ?? 0)]);
  }
  return rows;
}

// 지금 할 일이나 처리 결과를 알려준다.
function guideOf(dispute: DisputeDetail): string {
  const { canReply, canSendBack, replyDeadline, returnDeadline } = dispute;
  const buyer = dispute.role === 'BUYER';
  switch (dispute.status) {
    case 'REPLY_WAIT':
      if (buyer) {
        return '판매 회원의 소명을 기다리고 있습니다. 3일이 지나면 소명이 없어도 관리자가 판정합니다.';
      }
      return canReply
        ? `${formatDate(
            replyDeadline,
          )}까지 소명을 등록해 주세요. 소명이 없으면 신고 내용만 보고 판정합니다.`
        : '소명 기한이 지났습니다. 관리자가 판정합니다.';
    case 'JUDGE_WAIT':
      return '관리자가 양쪽 내용을 확인하고 있습니다. 결과가 나오면 알려드립니다.';
    case 'RETURN_WAIT':
      if (dispute.returnTrackingNo) {
        return '상품을 돌려보내는 중입니다. 판매 회원에게 도착하면 환불합니다.';
      }
      if (canSendBack) {
        return `환불이 결정되었습니다. ${formatDate(
          returnDeadline!,
        )}까지 받은 택배에 적힌 보내는 사람의 주소로 상품을 착불로 보내고, 아래에 송장번호를 입력해 주세요. 기한이 지나면 환불하지 않고 판매 회원에게 정산합니다.`;
      }
      return buyer
        ? '반송 기한이 지났습니다. 곧 정산으로 처리합니다.'
        : '환불이 결정되었습니다. 구매 회원이 상품을 착불로 돌려보내며, 배송비는 판매 회원이 냅니다.';
    case 'CLOSED_REFUND':
      return dispute.reason === 'NOT_RECEIVED'
        ? '환불로 처리했습니다.'
        : '환불로 처리했습니다. 상품은 판매 회원에게 돌아갔습니다.';
    case 'CLOSED_SETTLE':
      return buyer
        ? '거래 완료로 처리했습니다. 판매 대금은 판매 회원에게 정산합니다.'
        : '거래 완료로 처리했습니다. 판매 대금은 정산 내역에서 확인할 수 있습니다.';
  }
}

// 저장하면 분쟁의 상태가 바뀌어 폼이 사라진다.
type FormProps = { id: number; onSaved: () => void };

function ReplyForm({ id, onSaved }: FormProps) {
  const [reply, setReply] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<{
    reply?: string;
    photos?: string;
    form?: string;
  }>({});
  const [pending, setPending] = useState(false);

  function ask() {
    if (!reply.trim()) {
      return setErrors({ reply: '소명 내용을 입력해 주세요.' });
    }
    Alert.alert('소명을 등록할까요?', '등록한 뒤에는 고칠 수 없습니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '등록', onPress: submit },
    ]);
  }

  async function submit() {
    setErrors({});
    setPending(true);
    const form = toForm({ reply }, photos);
    const result = await postForm(`/api/disputes/${id}/reply`, form);
    setPending(false);
    if (result.ok) onSaved();
    else setErrors({ form: result.error.message });
  }

  return (
    <>
      <Heading>소명 등록</Heading>
      <TextArea
        label="소명 내용"
        hint={`${reply.length} / 500자 (구매 회원에게도 보입니다)`}
        value={reply}
        error={errors.reply}
        onChangeText={value => {
          setReply(value);
          setErrors(before => ({ ...before, reply: undefined }));
        }}
        maxLength={500}
      />
      <PhotoInput
        label="사진 (선택)"
        photos={photos}
        error={errors.photos}
        max={5}
        onChange={(next, error) => {
          setPhotos(next);
          setErrors(before => ({ ...before, photos: error }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '등록하는 중...' : '소명 등록하기'}
        disabled={pending}
        onPress={ask}
      />
    </>
  );
}

function SendBackForm({ id, onSaved }: FormProps) {
  const carriers = useLoad<{ carriers: string[] }>('/api/carriers');
  const [tracking, setTracking] = useState(noTracking);
  const [errors, setErrors] = useState<TrackingErrors & { form?: string }>({});
  const [pending, setPending] = useState(false);

  function ask() {
    const found = checkTracking(tracking);
    setErrors(found ?? {});
    if (found) return;
    Alert.alert(
      '이 송장번호가 맞나요?',
      `${
        tracking.carrier
      } ${tracking.trackingNo.trim()}\n입력한 뒤에는 고칠 수 없습니다.`,
      [
        { text: '아니요', style: 'cancel' },
        { text: '맞아요', onPress: submit },
      ],
    );
  }

  async function submit() {
    setPending(true);
    const result = await postJson(
      `/api/disputes/${id}/return-shipment`,
      tracking,
    );
    setPending(false);
    if (result.ok) onSaved();
    else setErrors({ form: result.error.message });
  }

  return (
    <>
      <Heading>돌려보낸 택배</Heading>
      {carriers.error && (
        <LoadError message={carriers.error} onRetry={carriers.reload} />
      )}
      <TrackingFields
        carriers={carriers.data?.carriers ?? []}
        value={tracking}
        errors={errors}
        onChange={(name, value) => {
          setTracking(before => ({ ...before, [name]: value }));
          setErrors(before => ({ ...before, [name]: undefined }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '저장하는 중...' : '송장번호 입력하기'}
        disabled={pending}
        onPress={ask}
      />
    </>
  );
}

const styles = StyleSheet.create({
  status: { fontSize: 18, fontWeight: '700', color: colors.green },
  guide: {
    padding: 14,
    borderRadius: 8,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    backgroundColor: colors.soft,
  },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
