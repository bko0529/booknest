import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type Props = {
  rows: [name: string, value: string][];
  // 맨 아래에 크게 보여줄 줄
  total?: [name: string, value: string];
};

// 이름과 값을 양쪽 끝에 나눠 보여주는 표
export const Lines = ({ rows, total }: Props) => (
  <View style={styles.box}>
    {rows.map(([name, value]) => (
      <View key={name} accessible style={styles.row}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    ))}
    {total && (
      <View accessible style={[styles.row, styles.total]}>
        <Text style={styles.totalText}>{total[0]}</Text>
        <Text style={[styles.value, styles.totalText]}>{total[1]}</Text>
      </View>
    )}
  </View>
);

const styles = StyleSheet.create({
  box: { gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  name: { fontSize: 15, color: colors.subText },
  value: {
    flexShrink: 1,
    fontSize: 15,
    textAlign: 'right',
    color: colors.text,
  },
  total: { paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  totalText: { fontSize: 17, fontWeight: '700', color: colors.text },
});
