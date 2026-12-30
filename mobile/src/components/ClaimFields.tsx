import type { Photo } from '../lib/photos';
import { PhotoInput } from './PhotoInput';
import { Chips, ErrorText, TextArea } from './ui';

export type Claim = { reason: string; detail: string; photos: Photo[] };
export type ClaimErrors = Partial<Record<keyof Claim | 'form', string>>;
export const noClaim: Claim = { reason: '', detail: '', photos: [] };

type Props = {
  claim: Claim;
  errors: ClaimErrors;
  onChange: (changes: Partial<Claim>, errors: ClaimErrors) => void;
  reasonLabel: string;
  reasons: [string, string][];
  detailLabel: string;
  detailNote?: string;
  maxLength: number;
  maxPhotos: number;
  photoRequired: boolean;
};

// 사유, 상세 내용, 사진 입력칸. 반품 요청과 분쟁 신고가 함께 쓴다.
export const ClaimFields = ({
  claim,
  errors,
  onChange,
  reasonLabel,
  reasons,
  detailLabel,
  detailNote = '',
  maxLength,
  maxPhotos,
  photoRequired,
}: Props) => (
  <>
    <Chips
      label={reasonLabel}
      role="radio"
      options={reasons}
      selected={[claim.reason]}
      // 사유에 따라 사진이 필요 없을 수 있어서 안내를 모두 지운다.
      onPress={reason => onChange({ reason }, {})}
    />
    <ErrorText>{errors.reason}</ErrorText>
    <TextArea
      label={detailLabel}
      hint={`${claim.detail.length} / ${maxLength}자${detailNote}`}
      value={claim.detail}
      error={errors.detail}
      onChangeText={detail =>
        onChange({ detail }, { ...errors, detail: undefined })
      }
      maxLength={maxLength}
    />
    <PhotoInput
      label={photoRequired ? '사진' : '사진 (선택)'}
      photos={claim.photos}
      error={errors.photos}
      max={maxPhotos}
      onChange={(photos, error) =>
        onChange({ photos }, { ...errors, photos: error })
      }
    />
    <ErrorText>{errors.form}</ErrorText>
  </>
);
