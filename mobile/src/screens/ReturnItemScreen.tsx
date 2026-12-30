import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  type ClaimErrors,
  ClaimFields,
  noClaim,
} from '../components/ClaimFields';
import { LoginRequired } from '../components/LoginRequired';
import { RefundSummary } from '../components/RefundSummary';
import { Button, FormScreen, LoadError, Loading } from '../components/ui';
import { postForm } from '../lib/api';
import { returnReasons } from '../lib/labels';
import { toForm } from '../lib/photos';
import type { ReturnPreview } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ itemId: number }>;

export const ReturnItemScreen = ({ route }: Props) => (
  <LoginRequired>
    <ReturnItem itemId={route.params.itemId} />
  </LoginRequired>
);

function ReturnItem({ itemId }: { itemId: number }) {
  const {
    data: preview,
    error,
    reload,
  } = useLoad<ReturnPreview>(`/api/order-items/${itemId}/return-preview`);
  return (
    <FormScreen>
      {preview ? (
        <ReturnForm itemId={itemId} preview={preview} />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

type FormProps = { itemId: number; preview: ReturnPreview };

// 반품을 요청한다. 사유를 고르면 돌려받을 금액을 보여준다 (FR-PO-04).
function ReturnForm({ itemId, preview }: FormProps) {
  const navigation = useNavigation();
  const [claim, setClaim] = useState(noClaim);
  const [errors, setErrors] = useState<ClaimErrors>({});
  const [pending, setPending] = useState(false);
  const { reason, detail, photos } = claim;
  const changeOfMind = reason === 'CHANGE_OF_MIND';
  // 새 책에는 등급이 없다.
  const reasons = Object.entries(returnReasons).filter(
    ([value]) => value !== 'GRADE_MISMATCH' || preview.type !== 'NEW',
  );

  // 서버도 같은 규칙으로 다시 검사한다.
  async function submit() {
    const found: ClaimErrors = {};
    if (!reason) found.reason = '반품 사유를 선택해 주세요.';
    if (!detail.trim()) found.detail = '상세 사유를 입력해 주세요.';
    if (reason && !changeOfMind && photos.length === 0) {
      found.photos = '상품의 상태를 확인할 수 있는 사진을 올려 주세요.';
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    const result = await postForm(
      `/api/order-items/${itemId}/return-requests`,
      toForm({ reason, detail }, photos),
    );
    setPending(false);
    if (result.ok) navigation.goBack();
    else setErrors({ form: result.error.message });
  }

  return (
    <>
      <View>
        <Text style={styles.title}>{preview.title}</Text>
        <Text style={styles.sub}>
          {preview.quantity}개
          {preview.quantity > 1 && ' (수량 전체를 함께 반품합니다)'}
        </Text>
      </View>
      <ClaimFields
        claim={claim}
        errors={errors}
        onChange={(changes, next) => {
          setClaim(before => ({ ...before, ...changes }));
          setErrors(next);
        }}
        reasonLabel="반품 사유"
        reasons={reasons}
        detailLabel="상세 사유"
        maxLength={300}
        maxPhotos={3}
        photoRequired={!changeOfMind}
      />
      {reason !== '' && (
        <RefundSummary
          refund={changeOfMind ? preview.changeOfMind : preview.sellerFault}
        >
          {changeOfMind &&
            '단순 변심이면 왕복 배송비 5,000원에서 이미 낸 배송비를 뺀 금액을 뺍니다. '}
          상품을 돌려받아 확인한 뒤 환불합니다.
        </RefundSummary>
      )}
      <Button
        title={pending ? '요청하는 중...' : '반품 요청하기'}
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
