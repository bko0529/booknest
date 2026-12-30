import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { postForm, putForm } from '../lib/api';
import { won } from '../lib/format';
import { grades } from '../lib/labels';
import { type Photo, toForm } from '../lib/photos';
import type { Grade, MyProduct } from '../lib/types';
import { colors } from '../theme';
import { AiDescription, AiGrade } from './AiPhotos';
import { PhotoInput } from './PhotoInput';
import { Button, Checkbox, Chips, ErrorText, Field, TextArea } from './ui';

const MAX_PHOTOS = 5;
const MAX_SHIPPING_FEE = 4000;

type Values = {
  grade: string;
  description: string;
  ownerNote: string;
  price: string;
  shippingFee: string;
};
type Errors = Partial<Record<keyof Values | 'photos' | 'form', string>>;

// 서버도 같은 규칙으로 다시 검사한다.
function check(values: Values, photoCount: number, listPrice: number): Errors {
  const errors: Errors = {};
  if (!values.grade) errors.grade = '등급을 선택해 주세요.';
  if (!values.description.trim()) {
    errors.description = '상태 설명을 입력해 주세요.';
  }
  if (photoCount === 0) errors.photos = '상품 사진을 1장 이상 올려 주세요.';
  const price = Number(values.price);
  if (!/^\d+$/.test(values.price) || price === 0) {
    errors.price = '판매가를 숫자로 입력해 주세요.';
  } else if (price > listPrice) {
    errors.price = `판매가는 정가(${won(listPrice)})보다 높을 수 없습니다.`;
  } else if (price % 100 !== 0) {
    errors.price = '판매가를 100원 단위로 입력해 주세요.';
  }
  const { shippingFee } = values;
  if (!/^\d+$/.test(shippingFee) || Number(shippingFee) > MAX_SHIPPING_FEE) {
    errors.shippingFee = '배송비를 0원부터 4,000원까지 입력해 주세요.';
  }
  return errors;
}

type Props = {
  listPrice: number;
  // product가 있으면 수정, isbn이 있으면 등록
  target: { product: MyProduct } | { isbn: string; grade?: Grade };
  onSaved: () => void;
};

// 판매 상품을 등록하거나 수정한다 (FR-MK-01, FR-MK-02).
export function ProductForm({ listPrice, target, onSaved }: Props) {
  const product = 'product' in target ? target.product : undefined;
  const [values, setValues] = useState<Values>({
    grade: 'isbn' in target ? target.grade ?? '' : target.product.grade,
    description: product?.description ?? '',
    ownerNote: product?.ownerNote ?? '',
    price: product ? String(product.price) : '',
    shippingFee: product ? String(product.shippingFee) : '',
  });
  const [acceptsOffers, setAcceptsOffers] = useState(
    product?.acceptsOffers ?? false,
  );
  const [savedUrls, setSavedUrls] = useState(product?.imageUrls ?? []);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  function change(name: keyof Values, value: string) {
    setValues(before => ({ ...before, [name]: value }));
    setErrors(before => ({ ...before, [name]: undefined }));
  }
  const field = (name: keyof Values) => ({
    value: values[name],
    error: errors[name],
    onChangeText: (value: string) => change(name, value),
  });

  async function submit() {
    const trimmed = {
      ...values,
      price: values.price.trim(),
      shippingFee: values.shippingFee.trim(),
    };
    const found = check(trimmed, savedUrls.length + photos.length, listPrice);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const form = toForm(
      {
        ...trimmed,
        acceptsOffers: String(acceptsOffers),
        keepImageUrls: savedUrls,
        ...('isbn' in target && { isbn: target.isbn }),
      },
      photos,
    );
    setPending(true);
    const result = product
      ? await putForm(`/api/member-products/${product.id}`, form)
      : await postForm('/api/member-products', form);
    setPending(false);
    if (result.ok) onSaved();
    else setErrors({ form: result.error.message });
  }

  return (
    <>
      <PhotoInput
        label="상품 사진"
        photos={photos}
        error={errors.photos}
        max={MAX_PHOTOS}
        savedUrls={savedUrls}
        onRemoveSaved={url => {
          setSavedUrls(before => before.filter(other => other !== url));
          setErrors(before => ({ ...before, photos: undefined }));
        }}
        onChange={(next, error) => {
          setPhotos(next);
          setErrors(before => ({ ...before, photos: error }));
        }}
      />
      <Chips
        label="등급"
        role="radio"
        options={Object.entries(grades)}
        selected={[values.grade]}
        onPress={grade => change('grade', grade)}
      />
      <ErrorText>{errors.grade}</ErrorText>
      {!product && <AiGrade photos={photos} />}
      <TextArea
        {...field('description')}
        label="상태 설명"
        hint={`구매자에게 보입니다. 접힘, 낙서, 얼룩을 적어 주세요. ${values.description.length} / 500자`}
        maxLength={500}
      />
      {!product && (
        <AiDescription
          photos={photos}
          written={values.description.trim() !== ''}
          onDraft={description => change('description', description)}
        />
      )}
      <Field
        {...field('ownerNote')}
        label="다음 주인에게 남기는 한 줄 (선택)"
        hint={`상품 목록에 보입니다. 연락처는 적을 수 없습니다. ${values.ownerNote.length} / 100자`}
        maxLength={100}
      />
      <Field
        {...field('price')}
        label="판매가 (원)"
        hint={`정가 ${won(listPrice)} 이하, 100원 단위`}
        keyboardType="number-pad"
        maxLength={8}
      />
      <Field
        {...field('shippingFee')}
        label="배송비 (원)"
        hint="0원부터 4,000원까지. 0원이면 무료 배송입니다."
        keyboardType="number-pad"
        maxLength={5}
      />
      <Checkbox
        label="가격 제안 받기"
        checked={acceptsOffers}
        onChange={setAcceptsOffers}
      />
      <Text style={styles.sub}>
        다른 회원이 판매가의 50% 이상으로 가격을 제안할 수 있습니다. 수락하거나
        거절할 수 있습니다.
        {product?.acceptsOffers &&
          ' 판매가를 바꾸면 답하지 않은 제안은 만료됩니다.'}
      </Text>
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={
          pending ? '저장하는 중...' : product ? '수정하기' : '판매 등록하기'
        }
        disabled={pending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
