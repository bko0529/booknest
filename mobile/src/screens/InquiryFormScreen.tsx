import {
  StackActions,
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import { PhotoInput } from '../components/PhotoInput';
import {
  Button,
  Chips,
  ErrorText,
  Field,
  FormScreen,
  LoadError,
  Loading,
  TextArea,
} from '../components/ui';
import { postForm, putForm } from '../lib/api';
import { formatDate } from '../lib/format';
import { supportCategories } from '../lib/labels';
import { type Photo, toForm } from '../lib/photos';
import type { Inquiry, InquiryTargets } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

const MAX_CONTENT = 1000;

// 문의 등록 (FR-CS-02)
export const NewInquiryScreen = () => (
  <LoginRequired>
    <FormScreen>
      <Prepare />
    </FormScreen>
  </LoginRequired>
);

type EditProps = StaticScreenProps<{ id: number }>;

// 문의 수정 (FR-CS-03)
export const EditInquiryScreen = ({ route }: EditProps) => (
  <LoginRequired>
    <FormScreen>
      <Edit id={route.params.id} />
    </FormScreen>
  </LoginRequired>
);

function Edit({ id }: { id: number }) {
  const {
    data: inquiry,
    error,
    reload,
  } = useLoad<Inquiry>(`/api/inquiries/${id}`);
  if (!inquiry) {
    return error ? <LoadError message={error} onRetry={reload} /> : <Loading />;
  }
  return inquiry.status === 'WAITING' ? (
    <Prepare inquiry={inquiry} />
  ) : (
    <Text style={styles.text}>답변이 등록된 문의는 수정할 수 없습니다.</Text>
  );
}

// 첨부할 수 있는 내 내역을 받은 뒤에 입력칸을 보여준다.
function Prepare({ inquiry }: { inquiry?: Inquiry }) {
  const {
    data: targets,
    error,
    reload,
  } = useLoad<InquiryTargets>('/api/inquiry-targets');
  if (!targets) {
    return error ? <LoadError message={error} onRetry={reload} /> : <Loading />;
  }
  return <InquiryForm targets={targets} inquiry={inquiry} />;
}

// 유형에 맞는 내역만 고를 수 있다. 서버도 다시 확인한다.
function targetOptions(
  category: string,
  { orderItems, buybacks }: InquiryTargets,
): [string, string][] {
  const ordered = ({ orderedAt }: { orderedAt: string }) =>
    `(${formatDate(orderedAt)} 주문)`;
  switch (category) {
    case 'BUYBACK':
      return buybacks.map(({ id, title, createdAt }) => [
        String(id),
        `${title} (${formatDate(createdAt)} 신청)`,
      ]);
    case 'ORDER':
    case 'RETURN':
      return orderItems
        .filter(item => item.bought)
        .map(item => [String(item.id), `${item.title} ${ordered(item)}`]);
    case 'MEMBER_TRADE':
      return orderItems
        .filter(item => item.memberTrade)
        .map(item => [
          String(item.id),
          `[${item.bought ? '산 책' : '판 책'}] ${item.title} ${ordered(item)}`,
        ]);
    default:
      return [];
  }
}

type Values = {
  category: string;
  target: string;
  title: string;
  content: string;
};
type Errors = Partial<Record<keyof Values | 'photos' | 'form', string>>;
// inquiry가 있으면 수정, 없으면 등록
type FormProps = { targets: InquiryTargets; inquiry?: Inquiry };

function InquiryForm({ targets, inquiry }: FormProps) {
  const navigation = useNavigation();
  const [values, setValues] = useState<Values>({
    category: inquiry?.category ?? '',
    target: inquiry?.target ? String(inquiry.target.id) : '',
    title: inquiry?.title ?? '',
    content: inquiry?.content ?? '',
  });
  const [savedUrls, setSavedUrls] = useState(inquiry?.imageUrls ?? []);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const { category, target, title, content } = values;

  const options = targetOptions(category, targets);
  // 목록에 없는 오래된 내역을 첨부했으면 그대로 남길 수 있게 넣는다.
  const attached = category === inquiry?.category ? inquiry.target : null;
  if (attached && !options.some(([id]) => id === String(attached.id))) {
    options.push([String(attached.id), attached.title]);
  }

  function change(changes: Partial<Values>) {
    setValues(before => ({ ...before, ...changes }));
    const [name] = Object.keys(changes);
    setErrors(before => ({ ...before, [name]: undefined, form: undefined }));
  }

  async function submit() {
    const found: Errors = {};
    if (!category) found.category = '문의 유형을 선택해 주세요.';
    if (!title.trim()) found.title = '제목을 입력해 주세요.';
    if (!content.trim()) found.content = '내용을 입력해 주세요.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const targetName =
      category === 'BUYBACK' ? 'buybackRequestId' : 'orderItemId';
    const form = toForm(
      {
        category,
        title,
        content,
        [targetName]: target,
        keepImageUrls: savedUrls,
      },
      photos,
    );
    setPending(true);
    const result = inquiry
      ? await putForm(`/api/inquiries/${inquiry.id}`, form)
      : await postForm<{ id: number }>('/api/inquiries', form);
    setPending(false);
    if (!result.ok) return setErrors({ form: result.error.message });
    if (inquiry) return navigation.goBack();
    // 뒤로 가면 문의를 또 쓰지 않게 이 화면을 문의 상세로 바꾼다.
    const { id } = result.data as { id: number };
    navigation.dispatch(StackActions.replace('Inquiry', { id }));
  }

  return (
    <>
      <Chips
        label="문의 유형"
        role="radio"
        options={Object.entries(supportCategories)}
        selected={[category]}
        // 유형이 바뀌면 첨부한 내역이 맞지 않을 수 있으므로 비운다.
        onPress={value =>
          value !== category && change({ category: value, target: '' })
        }
      />
      <ErrorText>{errors.category}</ErrorText>
      {options.length > 0 && (
        <Chips
          label="관련 내역 (선택) - 다시 누르면 빠집니다"
          role="radio"
          options={options}
          selected={[target]}
          onPress={id => change({ target: id === target ? '' : id })}
        />
      )}
      <Field
        label="제목"
        value={title}
        error={errors.title}
        maxLength={100}
        onChangeText={value => change({ title: value })}
      />
      <TextArea
        label="내용"
        hint={`${content.length} / 1,000자`}
        value={content}
        error={errors.content}
        maxLength={MAX_CONTENT}
        onChangeText={value => change({ content: value })}
      />
      <PhotoInput
        label="사진 (선택)"
        photos={photos}
        error={errors.photos}
        savedUrls={savedUrls}
        onRemoveSaved={url =>
          setSavedUrls(before => before.filter(other => other !== url))
        }
        onChange={(next, error) => {
          setPhotos(next);
          setErrors(before => ({ ...before, photos: error }));
        }}
      />
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={
          pending ? '저장하는 중...' : inquiry ? '문의 고치기' : '문의 등록'
        }
        disabled={pending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 16, lineHeight: 24, color: colors.text },
});
