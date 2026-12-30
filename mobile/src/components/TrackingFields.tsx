import { Chips, ErrorText, Field } from './ui';

export type Tracking = { carrier: string; trackingNo: string };
export type TrackingErrors = Partial<Tracking>;
export const noTracking: Tracking = { carrier: '', trackingNo: '' };

// 문제가 없으면 null. 서버도 같은 규칙으로 다시 검사한다.
export function checkTracking(tracking: Tracking): TrackingErrors | null {
  const digits = tracking.trackingNo.replace(/[\s-]/g, '');
  const errors: TrackingErrors = {};
  if (!tracking.carrier) errors.carrier = '택배사를 선택해 주세요.';
  if (!/^\d{10,14}$/.test(digits)) {
    errors.trackingNo = '송장번호를 숫자 10~14자리로 입력해 주세요.';
  }
  return errors.carrier || errors.trackingNo ? errors : null;
}

type Props = {
  carriers: string[];
  value: Tracking;
  errors: TrackingErrors;
  onChange: (name: keyof Tracking, value: string) => void;
};

// 택배사와 송장번호 입력칸. 발송 처리와 분쟁 상품 반송이 함께 쓴다.
export const TrackingFields = ({
  carriers,
  value,
  errors,
  onChange,
}: Props) => (
  <>
    <Chips
      label="택배사"
      role="radio"
      options={carriers.map(name => [name, name])}
      selected={[value.carrier]}
      onPress={name => onChange('carrier', name)}
    />
    <ErrorText>{errors.carrier}</ErrorText>
    <Field
      label="송장번호"
      value={value.trackingNo}
      error={errors.trackingNo}
      onChangeText={next => onChange('trackingNo', next)}
      keyboardType="number-pad"
      maxLength={20}
    />
  </>
);
