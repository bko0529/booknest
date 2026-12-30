import type { StaticScreenProps } from '@react-navigation/native';
import { type ComponentRef, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import {
  type BackgroundKey,
  backgrounds,
  type Card,
  SentenceCard,
} from '../components/SentenceCard';
import { Button, Chips, ErrorText, FormScreen } from '../components/ui';
import { CARD_SIZE } from '../lib/card';
import { colors } from '../theme';

const PADDING = 20;
const MAX_WIDTH = 480;
const options = Object.entries(backgrounds).map(
  ([key, { name }]): [string, string] => [key, name],
);

// 독서 기록의 문장으로 카드를 만들어 휴대폰의 공유 창으로 보낸다 (FR-RD-02).
export function SentenceCardScreen({ route }: StaticScreenProps<Card>) {
  const size = Math.min(useWindowDimensions().width - PADDING * 2, MAX_WIDTH);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [background, setBackground] = useState<BackgroundKey>('paper');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function share() {
    setError(undefined);
    setPending(true);
    try {
      const url = await captureRef(card, {
        format: 'png',
        width: CARD_SIZE,
        height: CARD_SIZE,
        sizeUnit: 'px',
        fileName: 'sentence-card',
      });
      // 공유 창을 그냥 닫은 것은 오류가 아니다.
      await Share.open({ url, type: 'image/png', failOnCancel: false });
    } catch {
      setError('문장 카드를 공유하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  }

  return (
    <FormScreen>
      <View style={styles.frame}>
        <SentenceCard
          ref={card}
          background={background}
          size={size}
          {...route.params}
        />
      </View>
      <Chips
        label="배경"
        role="radio"
        options={options}
        selected={[background]}
        onPress={key => setBackground(key as BackgroundKey)}
      />
      <Button
        title={pending ? '준비하는 중...' : '공유하기'}
        disabled={pending}
        onPress={share}
      />
      <ErrorText>{error}</ErrorText>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  // 테두리는 이미지에 들어가지 않는다.
  frame: {
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.inputLine,
  },
});
