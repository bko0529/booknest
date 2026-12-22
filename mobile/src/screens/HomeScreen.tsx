import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { apiUrl, getHealth } from '../lib/api';

export function HomeScreen() {
  const [message, setMessage] = useState('서버 확인 중...');

  useEffect(() => {
    getHealth().then(health => {
      setMessage(
        health
          ? `서버 연결 성공 (테이블 ${health.tables}개)`
          : `서버에 연결할 수 없습니다.\n${apiUrl}`,
      );
    });
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>새 책과 중고 책을 한곳에서</Text>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, backgroundColor: '#fff' },
  title: { fontSize: 22, fontWeight: '700', color: '#171717' },
  message: { fontSize: 16, color: '#404040' },
});
