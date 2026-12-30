import { StyleSheet, Text, View } from 'react-native';
import type { usePages } from '../lib/use-load';
import { colors } from '../theme';
import { Button, LoadError, Loading } from './ui';

type Props = {
  pages: Pick<
    ReturnType<typeof usePages>,
    'items' | 'loading' | 'error' | 'hasMore' | 'reload' | 'loadMore'
  >;
  // 목록이 비었을 때의 안내
  empty: string;
  // 이어서 받는 버튼의 글자
  more: string;
};

// 여러 쪽으로 나뉜 목록의 맨 아래에 받는 중, 오류, 빈 목록, 더 보기를 보여준다.
export function ListFooter({ pages, empty, more }: Props) {
  const { items, loading, error, hasMore, reload, loadMore } = pages;
  if (loading) return <Loading />;
  if (error) {
    return (
      <LoadError
        message={error}
        onRetry={items.length > 0 ? loadMore : reload}
      />
    );
  }
  if (items.length === 0) return <Text style={styles.text}>{empty}</Text>;
  return hasMore ? (
    <View style={styles.more}>
      <Button title={more} kind="line" onPress={loadMore} />
    </View>
  ) : null;
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  more: { marginTop: 16 },
});
