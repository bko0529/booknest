import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  type ClaimErrors,
  ClaimFields,
  noClaim,
} from '../components/ClaimFields';
import { LoginRequired } from '../components/LoginRequired';
import { Button, FormScreen, LoadError, Loading } from '../components/ui';
import { postForm } from '../lib/api';
import { disputeReasons } from '../lib/labels';
import { toForm } from '../lib/photos';
import type { DisputePreview } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ itemId: number }>;

export const DisputeItemScreen = ({ route }: Props) => (
  <LoginRequired>
    <DisputeItem itemId={route.params.itemId} />
  </LoginRequired>
);

function DisputeItem({ itemId }: { itemId: number }) {
  const {
    data: preview,
    error,
    reload,
  } = useLoad<DisputePreview>(`/api/order-items/${itemId}/dispute-preview`);
  return (
    <FormScreen>
      {preview ? (
        <DisputeForm itemId={itemId} preview={preview} />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

type FormProps = { itemId: number; preview: DisputePreview };

// 회원에게 산 상품의 문제를 신고한다 (FR-MK-08).
function DisputeForm({ itemId, preview }: FormProps) {
  const navigation = useNavigation();
  const [claim, setClaim] = useState(noClaim);
  const [errors, setErrors] = useState<ClaimErrors>({});
  const [pending, setPending] = useState(false);
  const { reason, detail, photos } = claim;
  const notReceived = reason === 'NOT_RECEIVED';

  // 서버도 같은 규칙으로 다시 검사한다.
  async function submit() {
    const found: ClaimErrors = {};
    if (!reason) found.reason = '분쟁 사유를 선택해 주세요.';
    if (!detail.trim()) found.detail = '상세 내용을 입력해 주세요.';
    if (reason && !notReceived && photos.length === 0) {
      found.photos = '받은 상품의 상태를 확인할 수 있는 사진을 올려 주세요.';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    const result = await postForm<{ id: number }>(
      `/api/order-items/${itemId}/disputes`,
      toForm({ reason, detail }, photos),
    );
    setPending(false);
    // 뒤로 가면 주문 상세가 나오게 신고 화면을 분쟁 화면으로 바꾼다.
    if (result.ok) {
      const { id } = result.data;
      navigation.dispatch(StackActions.replace('Dispute', { id }));
    } else setErrors({ form: result.error.message });
  }

  return (
    <>
      <Text style={styles.title}>{preview.title}</Text>
      <Text style={styles.sub}>
        신고하면 판매 대금 정산을 멈춥니다. 판매 회원이 3일 안에 소명하면
        관리자가 양쪽 내용을 확인하고 환불 또는 정산을 결정합니다.
      </Text>
      <ClaimFields
        claim={claim}
        errors={errors}
        onChange={(changes, next) => {
          setClaim(before => ({ ...before, ...changes }));
          setErrors(next);
        }}
        reasonLabel="분쟁 사유"
        reasons={preview.reasons.map(value => [value, disputeReasons[value]])}
        detailLabel="상세 내용"
        detailNote=" (판매 회원에게도 보입니다)"
        maxLength={500}
        maxPhotos={5}
        photoRequired={!notReceived}
      />
      <Button
        title={pending ? '신고하는 중...' : '분쟁 신고하기'}
        disabled={pending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
