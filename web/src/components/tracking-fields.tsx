import { Field, Select } from "./field";

export type Tracking = { carrier: string; trackingNo: string };
export type TrackingErrors = Partial<Tracking>;

// 문제가 없으면 null
export function checkTracking({ carrier, trackingNo }: Tracking): TrackingErrors | null {
  const errors = {
    carrier: carrier ? undefined : "택배사를 선택해 주세요.",
    trackingNo: /^\d{10,14}$/.test(trackingNo.replace(/[\s-]/g, ""))
      ? undefined
      : "송장번호를 숫자 10~14자리로 입력해 주세요.",
  };
  return errors.carrier || errors.trackingNo ? errors : null;
}

type Props = {
  id: number; // 한 화면에 여러 개를 놓을 수 있게 이름에 붙인다
  carriers: string[];
  value: Tracking;
  errors: TrackingErrors;
  onChange: (name: keyof Tracking, value: string) => void;
};

// 택배사와 송장번호 입력칸. 발송 처리와 분쟁 상품 반송이 함께 쓴다.
export const TrackingFields = ({ id, carriers, value, errors, onChange }: Props) => (
  <div className="grid gap-3 sm:grid-cols-2">
    <Select
      name={`carrier-${id}`}
      label="택배사"
      value={value.carrier}
      error={errors.carrier}
      options={carriers.map((name) => ({ value: name, label: name }))}
      onChange={(_name, next) => onChange("carrier", next)}
    />
    <Field
      name={`tracking-${id}`}
      label="송장번호"
      value={value.trackingNo}
      error={errors.trackingNo}
      inputMode="numeric"
      autoComplete="off"
      maxLength={20}
      onChange={(_name, next) => onChange("trackingNo", next)}
    />
  </div>
);
