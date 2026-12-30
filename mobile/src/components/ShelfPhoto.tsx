import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { postForm } from '../lib/api';
import { type Photo, toForm } from '../lib/photos';
import type { FoundBook } from '../lib/types';
import { colors } from '../theme';
import { BookCover } from './books';
import { PhotoInput } from './PhotoInput';
import { Button, Checkbox, ErrorText } from './ui';
import { useAi } from './use-ai';

type Found = { candidates: FoundBook[]; notFound: string[] };
type Props = {
  disabled: boolean;
  // 담았으면 true를 돌려준다.
  onAdd: (isbns: string[]) => Promise<boolean>;
};

// 책장 사진에서 책을 찾고, 맞는 것만 골라 판매 준비 목록에 담는다 (FR-MK-22).
export function ShelfPhoto({ disabled, onAdd }: Props) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState<string>();
  const [found, setFound] = useState<Found>();
  const [picked, setPicked] = useState<string[]>([]);
  const [pickError, setPickError] = useState<string>();
  const { ask, pending, error, consent } = useAi();

  function reset() {
    setFound(undefined);
    setPicked([]);
    setPickError(undefined);
  }

  function read() {
    if (photos.length === 0) {
      return setPhotoError('책장 사진을 먼저 올려 주세요.');
    }
    reset();
    ask(
      () => postForm<Found>('/api/shelf-photos', toForm({}, photos)),
      setFound,
    );
  }

  function toggle(isbn: string) {
    setPickError(undefined);
    setPicked(before =>
      before.includes(isbn)
        ? before.filter(other => other !== isbn)
        : [...before, isbn],
    );
  }

  async function save() {
    if (picked.length === 0) return setPickError('담을 책을 골라 주세요.');
    if (!(await onAdd(picked))) return;
    reset();
    setPhotos([]);
  }

  return (
    <View style={styles.box}>
      <PhotoInput
        label="책등이 보이는 책장 사진"
        photos={photos}
        error={photoError}
        max={1}
        onChange={(next, message) => {
          setPhotos(next);
          setPhotoError(message);
        }}
      />
      <Button
        title={pending ? '사진에서 책을 찾는 중...' : 'AI로 책 찾기'}
        kind="line"
        disabled={pending}
        onPress={read}
      />
      <ErrorText>
        {error && `${error} 아래에서 책을 직접 찾을 수도 있습니다.`}
      </ErrorText>
      {consent}
      {found?.candidates.length === 0 && (
        <Text style={styles.text}>
          사진에서 책을 찾지 못했습니다. 아래에서 책을 직접 찾아 담아 주세요.
        </Text>
      )}
      {found && found.candidates.length > 0 && (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.text}>
            AI가 찾은 후보 {found.candidates.length}권입니다. 내 책이 맞는 것만
            골라 주세요.
          </Text>
          {found.candidates.map(
            ({ isbn, title, author, publisher, coverUrl }) => (
              <View key={isbn} style={styles.row}>
                <Checkbox
                  accessibilityLabel={`${title} 고르기`}
                  checked={picked.includes(isbn)}
                  disabled={disabled}
                  onChange={() => toggle(isbn)}
                />
                {/* 체크 칸이 작아서 책을 눌러도 골라지게 한다. */}
                <Pressable
                  accessible={false}
                  disabled={disabled}
                  onPress={() => toggle(isbn)}
                  style={styles.book}
                >
                  <View style={styles.cover}>
                    <BookCover url={coverUrl} />
                  </View>
                  <View style={styles.info}>
                    <Text style={styles.title}>{title}</Text>
                    <Text style={styles.sub}>
                      {author} · {publisher}
                    </Text>
                  </View>
                </Pressable>
              </View>
            ),
          )}
          <ErrorText>{pickError}</ErrorText>
          <Button
            title={`고른 책 ${picked.length}권 담기`}
            disabled={disabled}
            onPress={save}
          />
        </>
      )}
      {found && found.notFound.length > 0 && (
        <Text style={styles.sub}>
          도서 정보를 찾지 못한 제목입니다. 아래에서 ISBN으로 찾아 담아 주세요.
          {'\n'}
          {found.notFound.map(title => `· ${title}`).join('\n')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  book: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { width: 64 },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
});
