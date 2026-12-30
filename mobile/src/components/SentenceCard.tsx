import type { ComponentRef, ReactNode, Ref } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { CARD_SIZE, fitSentence, LINE_HEIGHT, SENTENCE } from '../lib/card';

// px는 1080 칸의 길이를 화면의 길이로 바꾼다.
type Px = (value: number) => number;
type Background = {
  name: string;
  color: string;
  ink: string;
  gradient?: string;
  decorate?: (px: Px) => ReactNode;
};
type Box = { left?: number; top?: number; width: number; height: number };

const at = (px: Px, { left = 0, top = 0, width, height }: Box) => ({
  position: 'absolute' as const,
  left: px(left),
  top: px(top),
  width: px(width),
  height: px(height),
});

const gridLines = Array.from({ length: 17 }, (_, i) => 60 + i * 60);
const stars = [
  [930, 110, 46],
  [110, 90, 4],
  [260, 60, 3],
  [430, 110, 3],
  [640, 70, 4],
  [780, 130, 3],
  [70, 420, 3],
  [1020, 520, 4],
  [60, 820, 3],
  [1010, 860, 3],
];
const trees = [
  [80, 190],
  [220, 130],
  [380, 170],
  [560, 110],
  [720, 180],
  [870, 130],
  [1000, 200],
];

// 배경 5가지. 웹의 문장 카드와 모양이 같다. color는 고르는 버튼에 보여줄 색, ink는 글자색이다.
export const backgrounds = {
  paper: {
    name: '원고지',
    color: '#f6efdf',
    ink: '#2f2a22',
    decorate: px => (
      <>
        {gridLines.map(line => (
          <View
            key={`row${line}`}
            style={[
              styles.grid,
              at(px, { left: 60, top: line - 1, width: 960, height: 2 }),
            ]}
          />
        ))}
        {gridLines.map(line => (
          <View
            key={`column${line}`}
            style={[
              styles.grid,
              at(px, { left: line - 1, top: 60, width: 2, height: 960 }),
            ]}
          />
        ))}
        {/* 글자가 칸에 묻히지 않게 가운데를 덮는다. */}
        <View
          style={[
            styles.paper,
            at(px, { left: 91, top: 91, width: 898, height: 898 }),
          ]}
        />
      </>
    ),
  },
  night: {
    name: '달밤',
    color: '#1a2747',
    ink: '#f4ecd2',
    gradient: 'linear-gradient(#101a33, #2b3d68)',
    decorate: px =>
      stars.map(([x, y, r]) => (
        <View
          key={x}
          style={[
            styles.star,
            { borderRadius: px(r) },
            at(px, { left: x - r, top: y - r, width: r * 2, height: r * 2 }),
          ]}
        />
      )),
  },
  forest: {
    name: '숲',
    color: '#1f4d3a',
    ink: '#f3f5e6',
    decorate: px =>
      trees.map(([x, height]) => (
        <View
          key={x}
          style={[
            styles.tree,
            {
              left: px(x - 90),
              top: px(CARD_SIZE - height),
              borderLeftWidth: px(90),
              borderRightWidth: px(90),
              borderBottomWidth: px(height),
            },
          ]}
        />
      )),
  },
  sunset: {
    name: '노을',
    color: '#a5434a',
    ink: '#fff6ea',
    gradient: 'linear-gradient(#5d2a52, #c2543f)',
  },
  cover: {
    name: '책 표지',
    color: '#ffffff',
    ink: '#1d1d1b',
    decorate: px => (
      <>
        <View
          style={[styles.spine, at(px, { width: 44, height: CARD_SIZE })]}
        />
        <View
          style={[
            styles.frame,
            { borderWidth: px(3) },
            at(px, { left: 84, top: 60, width: 936, height: 960 }),
          ]}
        />
      </>
    ),
  },
} satisfies Record<string, Background>;
export type BackgroundKey = keyof typeof backgrounds;

export type Card = { sentence: string; title: string; author: string };
type Props = Card & {
  ref?: Ref<ComponentRef<typeof View>>;
  background: BackgroundKey;
  // 화면에 보여줄 한 변의 길이
  size: number;
};

// 이미지로 만들 카드. 문장, 책 제목, 저자를 항상 함께 보여준다 (FR-RD-02).
// 휴대폰의 글자 크기 설정에 따라 이미지가 달라지지 않게 글자를 키우지 않는다.
export function SentenceCard({
  ref,
  background,
  size,
  sentence,
  title,
  author,
}: Props) {
  const px: Px = value => (value * size) / CARD_SIZE;
  const { color, ink, gradient, decorate }: Background =
    backgrounds[background];
  const fitted = fitSentence(sentence);
  const line = (text: string, top: number, fontSize: number, bold = false) => (
    <View
      style={[
        styles.center,
        at(px, { left: 120, top, width: 840, height: 56 }),
      ]}
    >
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={26 / fontSize}
        style={[
          styles.text,
          bold && styles.bold,
          { color: ink, fontSize: px(fontSize) },
        ]}
      >
        {text}
      </Text>
    </View>
  );
  return (
    <View
      ref={ref}
      // Android가 이 칸을 합쳐 없애면 이미지로 만들 수 없다.
      collapsable={false}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`문장 카드: ${sentence} ${title}, ${author}`}
      style={[
        styles.card,
        {
          width: size,
          height: size,
          backgroundColor: color,
          experimental_backgroundImage: gradient,
        },
      ]}
    >
      {decorate?.(px)}
      <View style={[styles.center, at(px, SENTENCE)]}>
        <Text
          allowFontScaling={false}
          lineBreakStrategyIOS="hangul-word"
          style={[
            styles.text,
            {
              color: ink,
              fontSize: px(fitted.size),
              lineHeight: px(fitted.size * LINE_HEIGHT),
            },
          ]}
        >
          {fitted.text}
        </Text>
      </View>
      <View
        style={[
          { backgroundColor: ink },
          at(px, { left: 510, top: 830, width: 60, height: 3 }),
        ]}
      />
      {line(title, 862, 40, true)}
      {line(author, 920, 32)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  center: { justifyContent: 'center' },
  // 아이폰에는 한글 명조체가 없어서 기본 글꼴로 보여준다.
  text: {
    textAlign: 'center',
    fontFamily: Platform.select({ android: 'serif' }),
  },
  bold: { fontWeight: '700' },
  grid: { backgroundColor: '#e3cfae' },
  paper: { backgroundColor: '#f6efdf' },
  star: { backgroundColor: '#f4e3a8' },
  // 너비가 없는 칸의 아래 테두리만 칠하면 세모가 된다.
  tree: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#2a614a',
  },
  spine: { backgroundColor: '#15803d' },
  frame: { borderColor: '#15803d' },
});
