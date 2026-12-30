import type { StaticScreenProps } from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Done } from '../components/Done';
import { LoginRequired } from '../components/LoginRequired';
import {
  Button,
  Chips,
  ErrorText,
  FormScreen,
  TextArea,
} from '../components/ui';
import { postJson } from '../lib/api';
import { reportReasons } from '../lib/labels';
import { colors } from '../theme';

const MAX_LENGTH = 300;

// name은 신고할 상품이 무엇인지 보여줄 글이다.
type Props = StaticScreenProps<{ productId: number; name: string }>;
type Errors = { reason?: string; detail?: string; form?: string };

export const ReportScreen = ({ route }: Props) => (
  <LoginRequired>
    <Report {...route.params} />
  </LoginRequired>
);

// 회원 중고의 판매 글을 관리자에게 신고한다 (FR-MK-12).
function Report({ productId, name }: Props['route']['params']) {
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    const found: Errors = {};
    if (!reason) found.reason = '신고 사유를 선택해 주세요.';
    if (!detail.trim()) found.detail = '상세 내용을 입력해 주세요.';
    setErrors(found);
    if (found.reason || found.detail) return;
    setPending(true);
    const result = await postJson(`/api/products/${productId}/reports`, {
      reason,
      detail,
    });
    setPending(false);
    if (result.ok) setDone(true);
    else setErrors({ form: result.error.message });
  }

  if (done) return <Done>신고를 접수했습니다. 관리자가 확인합니다.</Done>;
  return (
    <FormScreen>
      <Text style={styles.title}>{name}</Text>
      <Text style={styles.sub}>
        누가 신고했는지 판매 회원에게 알리지 않습니다.
      </Text>
      <Chips
        label="신고 사유"
        role="radio"
        options={Object.entries(reportReasons)}
        selected={[reason]}
        onPress={value => {
          setReason(value);
          setErrors(before => ({ ...before, reason: undefined }));
        }}
      />
      <ErrorText>{errors.reason}</ErrorText>
      <TextArea
        label="상세 내용"
        hint={`${detail.length} / ${MAX_LENGTH}자`}
        value={detail}
        error={errors.detail}
        maxLength={MAX_LENGTH}
        onChangeText={value => {
          setDetail(value);
          setErrors(before => ({ ...before, detail: undefined }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={pending ? '신고하는 중...' : '신고하기'}
        disabled={pending}
        onPress={submit}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
