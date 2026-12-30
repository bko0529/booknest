import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Menu, MenuItem } from '../components/Menu';
import {
  Chips,
  FormScreen,
  Heading,
  LoadError,
  Loading,
} from '../components/ui';
import { supportCategories } from '../lib/labels';
import type { Faq } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

const ALL = '';

// 자주 묻는 질문과 문의. 질문은 로그인하지 않아도 볼 수 있다 (FR-CS-01).
export function SupportScreen() {
  const navigation = useNavigation();
  const { data, error, reload } = useLoad<{ faqs: Faq[] }>('/api/faqs');
  const [category, setCategory] = useState(ALL);
  const [openId, setOpenId] = useState<number>();
  const shown = data?.faqs.filter(
    faq => category === ALL || faq.category === category,
  );
  return (
    <FormScreen>
      <Menu>
        <MenuItem
          title="문의하기"
          onPress={() => navigation.navigate('NewInquiry')}
        />
        <MenuItem
          title="내 문의 내역"
          onPress={() => navigation.navigate('Inquiries')}
        />
      </Menu>
      <Heading>자주 묻는 질문</Heading>
      <Chips
        label="질문 유형"
        role="radio"
        options={[[ALL, '전체'], ...Object.entries(supportCategories)]}
        selected={[category]}
        onPress={setCategory}
      />
      {error && <LoadError message={error} onRetry={reload} />}
      {!shown && !error && <Loading />}
      {shown?.length === 0 && (
        <Text style={styles.text}>아직 등록된 질문이 없습니다.</Text>
      )}
      <View>
        {shown?.map(faq => {
          const expanded = faq.id === openId;
          return (
            <View key={faq.id} style={styles.faq}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setOpenId(expanded ? undefined : faq.id)}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text style={styles.sub}>
                  {supportCategories[faq.category]}
                </Text>
                <Text style={styles.question}>{faq.question}</Text>
              </Pressable>
              {expanded && <Text style={styles.text}>{faq.answer}</Text>}
            </View>
          );
        })}
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  faq: {
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  pressed: { opacity: 0.6 },
  question: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.text,
  },
  text: { fontSize: 15, lineHeight: 24, color: colors.text },
  sub: { fontSize: 14, color: colors.subText },
});
