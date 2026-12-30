import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { deleteJson, postForm, putForm } from '../lib/api';
import { type Photo, toForm } from '../lib/photos';
import { useSession } from '../lib/session';
import type { MyReview as Mine, Review } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';
import { PhotoInput } from './PhotoInput';
import {
  Button,
  Chips,
  ErrorText,
  LinkText,
  LoadError,
  Loading,
  TextArea,
} from './ui';

type Props = { bookId: number; onChanged: () => void };

const rule = '이 도서를 구매확정한 회원만 리뷰를 쓸 수 있습니다.';

// 리뷰를 쓰거나, 이미 쓴 내 리뷰를 고치고 지운다 (FR-PO-07).
export function MyReview({ bookId, onChanged }: Props) {
  const navigation = useNavigation();
  const { user } = useSession();
  if (user) {
    return <Loaded key={user.id} bookId={bookId} onChanged={onChanged} />;
  }
  return (
    <>
      <Text style={styles.sub}>{rule}</Text>
      <LinkText onPress={() => navigation.navigate('Login')}>로그인</LinkText>
    </>
  );
}

function Loaded({ bookId, onChanged }: Props) {
  const {
    data: mine,
    error: loadError,
    reload,
  } = useLoad<Mine>(`/api/books/${bookId}/reviews/mine`);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  if (!mine) {
    return loadError ? (
      <LoadError message={loadError} onRetry={reload} />
    ) : (
      <Loading />
    );
  }
  if (mine.status === 'REMOVED') {
    return (
      <Text style={styles.sub}>
        관리자가 리뷰를 삭제한 도서에는 다시 등록할 수 없습니다.
      </Text>
    );
  }
  if (mine.status === 'NOT_CONFIRMED') {
    return <Text style={styles.sub}>{rule}</Text>;
  }

  // 내 리뷰와 아래의 리뷰 목록을 함께 새로 받는다.
  function refresh() {
    setEditing(false);
    reload();
    onChanged();
  }

  const { review } = mine;
  if (!review || editing) {
    return (
      <View style={styles.box}>
        <Text accessibilityRole="header" style={styles.title}>
          {review ? '리뷰 수정' : '리뷰 쓰기'}
        </Text>
        <ReviewForm
          bookId={bookId}
          review={review ?? undefined}
          onSaved={refresh}
        />
        {review && (
          <Button
            title="수정 그만두기"
            kind="line"
            onPress={() => setEditing(false)}
          />
        )}
      </View>
    );
  }

  const ask = () =>
    Alert.alert(
      '내 리뷰를 삭제할까요?',
      '사진도 함께 지워지고 되돌릴 수 없습니다.',
      [
        { text: '아니요', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => remove(review.id),
        },
      ],
    );

  async function remove(id: number) {
    setError(undefined);
    setPending(true);
    const result = await deleteJson(`/api/reviews/${id}`);
    setPending(false);
    if (result.ok) refresh();
    else setError(result.error.message);
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.title}>
        내 리뷰
      </Text>
      <Text style={styles.text}>
        {review.rating}점을 주었습니다. 리뷰는 도서마다 한 번만 쓸 수 있고,
        언제든 수정할 수 있습니다.
      </Text>
      <View style={styles.actions}>
        <LinkText
          label="내 리뷰 수정"
          disabled={pending}
          onPress={() => setEditing(true)}
        >
          수정
        </LinkText>
        <LinkText label="내 리뷰 삭제" disabled={pending} onPress={ask}>
          삭제
        </LinkText>
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const ratings: [string, string][] = [1, 2, 3, 4, 5].map(value => [
  String(value),
  `${value}점`,
]);

type FormProps = { bookId: number; review?: Review; onSaved: () => void };
type Errors = {
  rating?: string;
  content?: string;
  photos?: string;
  form?: string;
};

// review가 있으면 수정, 없으면 등록
function ReviewForm({ bookId, review, onSaved }: FormProps) {
  const [rating, setRating] = useState(review ? String(review.rating) : '');
  const [content, setContent] = useState(review?.content ?? '');
  const [savedUrls, setSavedUrls] = useState(review?.imageUrls ?? []);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);

  async function submit() {
    const found: Errors = {};
    if (!rating) found.rating = '평점을 선택해 주세요.';
    if (!content.trim()) found.content = '리뷰 내용을 입력해 주세요.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const form = toForm({ rating, content, keepImageUrls: savedUrls }, photos);
    setPending(true);
    const result = review
      ? await putForm(`/api/reviews/${review.id}`, form)
      : await postForm(`/api/books/${bookId}/reviews`, form);
    setPending(false);
    if (result.ok) onSaved();
    else setErrors({ form: result.error.message });
  }

  return (
    <>
      <Chips
        label="평점"
        role="radio"
        options={ratings}
        selected={[rating]}
        onPress={value => {
          setRating(value);
          setErrors(before => ({ ...before, rating: undefined }));
        }}
      />
      <ErrorText>{errors.rating}</ErrorText>
      <TextArea
        label="내용"
        hint={`${content.length} / 500자`}
        value={content}
        error={errors.content}
        onChangeText={value => {
          setContent(value);
          setErrors(before => ({ ...before, content: undefined }));
        }}
        maxLength={500}
      />
      <PhotoInput
        label="사진 (선택)"
        photos={photos}
        error={errors.photos}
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
      <ErrorText>{errors.form}</ErrorText>
      <Button
        title={
          pending
            ? '저장하는 중...'
            : review
            ? '리뷰 수정하기'
            : '리뷰 등록하기'
        }
        disabled={pending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 12,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  actions: { flexDirection: 'row', gap: 24 },
});
