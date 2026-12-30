import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { postForm } from '../lib/api';
import { judgedGrades } from '../lib/labels';
import { type Photo, toForm } from '../lib/photos';
import { colors } from '../theme';
import { Button, ErrorText } from './ui';
import { useAi } from './use-ai';

const noPhotos = '책 사진을 먼저 올려 주세요.';

type Suggestion = { grade: keyof typeof judgedGrades; reason: string } | null;

// 사진으로 등급을 제안받는다 (FR-MK-21). 등급은 자동으로 고르지 않는다.
export function AiGrade({ photos }: { photos: Photo[] }) {
  const { ask, pending, error, setError, consent } = useAi();
  const [answer, setAnswer] = useState<{
    photos: Photo[];
    suggestion: Suggestion;
  }>();

  function run() {
    if (photos.length === 0) return setError(noPhotos);
    ask(
      () =>
        postForm<{ suggestion: Suggestion }>(
          '/api/ai-grades',
          toForm({}, photos),
        ),
      ({ suggestion }) => setAnswer({ photos, suggestion }),
    );
  }

  // 사진을 바꾸면 예전 제안은 숨긴다.
  const shown = !pending && !error && answer?.photos === photos && answer;
  return (
    <View style={styles.box}>
      <Button
        title={pending ? '사진을 보는 중...' : 'AI에게 등급 물어보기'}
        kind="line"
        disabled={pending}
        onPress={run}
      />
      <ErrorText>{error}</ErrorText>
      {shown && (
        <View accessibilityLiveRegion="polite" style={styles.answer}>
          {shown.suggestion ? (
            <>
              <Text style={styles.strong}>
                AI 제안: {judgedGrades[shown.suggestion.grade]}
              </Text>
              <Text style={styles.text}>{shown.suggestion.reason}</Text>
              <Text style={styles.sub}>
                참고용입니다. 책을 보고 등급을 직접 골라 주세요.
              </Text>
            </>
          ) : (
            <Text style={styles.text}>
              사진으로는 등급을 판단하기 어렵습니다. 등급을 직접 골라 주세요.
            </Text>
          )}
        </View>
      )}
      {consent}
    </View>
  );
}

type DraftProps = {
  photos: Photo[];
  // 이미 쓴 설명이 있는지
  written: boolean;
  onDraft: (description: string) => void;
};

// 사진으로 상태 설명의 초안을 받아 입력칸에 채운다 (FR-MK-20). 등록은 회원이 직접 한다.
export function AiDescription({ photos, written, onDraft }: DraftProps) {
  const { ask, pending, error, setError, consent } = useAi();
  const [message, setMessage] = useState<string>();

  function run() {
    setMessage(undefined);
    if (photos.length === 0) return setError(noPhotos);
    if (!written) return send();
    Alert.alert('AI 초안으로 바꿀까요?', '지금 쓴 상태 설명은 지워집니다.', [
      { text: '아니요', style: 'cancel' },
      { text: '바꾸기', style: 'destructive', onPress: send },
    ]);
  }

  const send = () =>
    ask(
      () =>
        postForm<{ description: string | null }>(
          '/api/ai-descriptions',
          toForm({}, photos),
        ),
      ({ description }) => {
        if (description === null) {
          return setMessage(
            '사진으로는 책의 상태를 알기 어렵습니다. 상태 설명을 직접 입력해 주세요.',
          );
        }
        onDraft(description);
        setMessage('초안을 채웠습니다. 실제 책과 맞는지 확인하고 고쳐 주세요.');
      },
    );

  return (
    <View style={styles.box}>
      <Button
        title={pending ? '사진을 보는 중...' : 'AI로 상태 설명 초안 쓰기'}
        kind="line"
        disabled={pending}
        onPress={run}
      />
      <ErrorText>{error}</ErrorText>
      {message && (
        <Text accessibilityLiveRegion="polite" style={styles.done}>
          {message}
        </Text>
      )}
      {consent}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  answer: {
    gap: 4,
    padding: 12,
    borderRadius: 6,
    backgroundColor: colors.greenSoft,
  },
  strong: { fontSize: 15, fontWeight: '700', color: colors.text },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  done: { fontSize: 14, lineHeight: 20, color: colors.green },
});
