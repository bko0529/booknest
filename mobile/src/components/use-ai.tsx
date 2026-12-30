import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type ApiResult, putJson } from '../lib/api';
import type { AiConsent } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';
import { Button, ErrorText, Heading, LoadError, Loading } from './ui';

// AI 기능을 부르는 공통 틀 (FR-ES-09). 처음 쓰는 회원이면 전송 동의 창을 열고, 동의하면 하려던 일을 이어서 한다.
// 돌려준 consent를 화면에 함께 그려야 창이 보인다.
export function useAi() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [waiting, setWaiting] = useState<{ retry: () => void }>();

  async function ask<T>(
    send: () => Promise<ApiResult<T>>,
    onDone: (data: T) => void,
  ) {
    setError(undefined);
    setPending(true);
    const result = await send();
    setPending(false);
    if (result.ok) return onDone(result.data);
    if (result.error.code === 'AI_CONSENT_REQUIRED') {
      return setWaiting({ retry: () => ask(send, onDone) });
    }
    setError(result.error.message);
  }

  const consent = waiting && (
    <ConsentWindow
      onClose={() => setWaiting(undefined)}
      onAgreed={() => {
        setWaiting(undefined);
        waiting.retry();
      }}
    />
  );
  return { ask, pending, error, setError, consent };
}

type Props = { onClose: () => void; onAgreed: () => void };

function ConsentWindow({ onClose, onAgreed }: Props) {
  const {
    data: term,
    error: loadError,
    reload,
  } = useLoad<AiConsent>('/api/users/me/ai-consent');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function agree(version: string) {
    setError(undefined);
    setPending(true);
    const result = await putJson('/api/users/me/ai-consent', { version });
    setPending(false);
    if (result.ok) onAgreed();
    else setError(result.error.message);
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.back}>
        <View accessibilityViewIsModal style={styles.window}>
          <Heading>{term?.title ?? 'AI 기능 사용 동의'}</Heading>
          {term ? (
            <ScrollView style={styles.scroll}>
              <Text style={styles.text}>{term.content}</Text>
            </ScrollView>
          ) : loadError ? (
            <LoadError message={loadError} onRetry={reload} />
          ) : (
            <Loading />
          )}
          <ErrorText>{error}</ErrorText>
          <Button
            title={pending ? '저장하는 중...' : '동의하고 쓰기'}
            disabled={!term || pending}
            onPress={() => term && agree(term.version)}
          />
          <Button
            title="동의하지 않기"
            kind="line"
            disabled={pending}
            onPress={onClose}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  window: {
    maxHeight: '80%',
    gap: 16,
    padding: 20,
    borderRadius: 8,
    backgroundColor: colors.background,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
});
