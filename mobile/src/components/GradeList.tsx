import { Pressable, StyleSheet, Text, View } from 'react-native';
import { won } from '../lib/format';
import { gradeGuides, grades } from '../lib/labels';
import type { Grade, GradePrices } from '../lib/types';
import { colors } from '../theme';

const gradeKeys: Grade[] = ['BEST', 'GOOD', 'FAIR'];

type Props = {
  selected?: Grade;
  onSelect: (grade: Grade) => void;
  // 있으면 등급마다 매입가를 보여주고, 매입하지 않는 등급은 고르지 못하게 한다.
  prices?: GradePrices;
};

// 등급 기준을 읽고 내 책의 등급을 고른다.
export const GradeList = ({ selected, onSelect, prices }: Props) => (
  <View>
    <Text style={styles.text}>내 책의 상태에 맞는 등급을 골라 주세요.</Text>
    {gradeKeys.map(grade => {
      const price = prices?.[grade];
      const checked = grade === selected;
      const disabled = price === null;
      return (
        <Pressable
          key={grade}
          accessibilityRole="radio"
          accessibilityState={{ checked, disabled }}
          disabled={disabled}
          onPress={() => onSelect(grade)}
          style={[
            styles.row,
            checked && styles.rowOn,
            disabled && styles.rowOff,
          ]}
        >
          <View style={styles.info}>
            <Text style={[styles.grade, checked && styles.gradeOn]}>
              {grades[grade]}
            </Text>
            <Text style={styles.sub}>{gradeGuides[grade]}</Text>
          </View>
          {price !== undefined && (
            <Text style={styles.price}>
              {price === null ? '매입 불가' : won(price)}
            </Text>
          )}
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  text: { marginBottom: 8, fontSize: 15, lineHeight: 22, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.inputLine,
  },
  rowOn: { borderColor: colors.green, backgroundColor: colors.greenSoft },
  rowOff: { opacity: 0.6 },
  info: { flex: 1, gap: 2 },
  grade: { fontSize: 16, fontWeight: '600', color: colors.text },
  gradeOn: { color: colors.green },
  sub: { fontSize: 14, lineHeight: 20, color: colors.subText },
  price: { fontSize: 15, fontWeight: '700', color: colors.text },
});
