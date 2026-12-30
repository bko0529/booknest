import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import { Button, ErrorText, LoadError, Loading } from '../components/ui';
import { patchJson } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Notification } from '../lib/types';
import { usePages } from '../lib/use-load';
import { colors } from '../theme';

export const NotificationsScreen = () => (
  <LoginRequired>
    <Notifications />
  </LoginRequired>
);

function Notifications() {
  const navigation = useNavigation();
  const { items, hasMore, loading, error, reload, loadMore } =
    usePages<Notification>('/api/notifications', 'notifications');
  // 이 화면에서 읽은 알림. 목록을 다시 받지 않고 읽음으로 보여준다.
  const [readIds, setReadIds] = useState<number[]>([]);
  const [notice, setNotice] = useState<{ id: number; message: string }>();
  const [pending, setPending] = useState(false);
  const [readAllError, setReadAllError] = useState<string>();

  // 화면 이동을 기다리게 하지 않는다. 읽음으로 바꾸지 못하면 읽지 않은 알림으로 남는다.
  async function markRead(id: number) {
    const result = await patchJson(`/api/notifications/${id}`, {});
    if (result.ok) setReadIds(before => [...before, id]);
  }

  // 누르면 읽음으로 바꾸고 관련 화면으로 간다 (FR-UM-11).
  function press({ id, linkPath, read }: Notification) {
    setNotice(undefined);
    if (!read && !readIds.includes(id)) markRead(id);
    if (!linkPath) return;
    const [, name, value] =
      linkPath.match(/^\/(books|my-page\/orders)\/(\d+)$/) ?? [];
    if (name === 'books') navigation.navigate('Book', { id: Number(value) });
    else if (name) navigation.navigate('Order', { id: Number(value) });
    else
      setNotice({
        id,
        message: '자세한 내용은 북네스트 웹에서 볼 수 있습니다.',
      });
  }

  async function readAll() {
    setReadAllError(undefined);
    setPending(true);
    const result = await patchJson('/api/notifications', {});
    setPending(false);
    if (result.ok) reload();
    else setReadAllError(result.error.message);
  }

  return (
    <FlatList
      data={items}
      keyExtractor={item => String(item.id)}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        items.length > 0 ? (
          <View style={styles.header}>
            <Button
              title="모두 읽음으로 바꾸기"
              kind="line"
              disabled={pending || loading}
              onPress={readAll}
            />
            <ErrorText>{readAllError}</ErrorText>
            <Text style={styles.sub}>알림은 90일 동안 보관합니다.</Text>
          </View>
        ) : undefined
      }
      renderItem={({ item }) => {
        const read = item.read || readIds.includes(item.id);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => press(item)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <Text style={[styles.title, read && styles.readTitle]}>
              {!read && <Text style={styles.new}>새 알림 </Text>}
              {item.title}
            </Text>
            <Text style={[styles.text, read && styles.readText]}>
              {item.content}
            </Text>
            <Text style={styles.sub}>{formatDate(item.createdAt)}</Text>
            {notice?.id === item.id && (
              <Text accessibilityLiveRegion="polite" style={styles.new}>
                {notice.message}
              </Text>
            )}
          </Pressable>
        );
      }}
      ListEmptyComponent={
        !loading && !error ? (
          <Text style={styles.text}>받은 알림이 없습니다.</Text>
        ) : undefined
      }
      ListFooterComponent={
        <>
          {loading && <Loading />}
          {error && (
            <LoadError
              message={error}
              onRetry={items.length > 0 ? loadMore : reload}
            />
          )}
          {!loading && !error && hasMore && (
            <View style={styles.more}>
              <Button title="알림 더 보기" kind="line" onPress={loadMore} />
            </View>
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 20 },
  header: { gap: 8, marginBottom: 8 },
  item: {
    gap: 4,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { backgroundColor: colors.soft },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  readTitle: { fontWeight: '400', color: colors.subText },
  new: { fontSize: 14, fontWeight: '600', color: colors.green },
  text: { fontSize: 15, lineHeight: 22, color: colors.text },
  readText: { color: colors.subText },
  sub: { fontSize: 14, color: colors.subText },
  more: { marginTop: 16 },
});
