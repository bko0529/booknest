import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { getImageUrl, imageSource } from '../lib/api';
import { type Photo, pickPhotos } from '../lib/photos';
import { colors } from '../theme';
import { Button, ErrorText, LinkText } from './ui';

type Props = {
  label: string;
  photos: Photo[];
  error?: string;
  max?: number;
  onChange: (photos: Photo[], error?: string) => void;
  // 이미 올린 사진. 수정할 때만 쓴다.
  savedUrls?: string[];
  onRemoveSaved?: (url: string) => void;
};

// 사진을 여러 번 나눠서 고를 수 있다.
export function PhotoInput({
  label,
  photos,
  error,
  max = 3,
  onChange,
  savedUrls = [],
  onRemoveSaved,
}: Props) {
  const [picking, setPicking] = useState(false);
  const left = max - savedUrls.length - photos.length;

  async function add() {
    setPicking(true);
    const picked = await pickPhotos(left);
    setPicking(false);
    onChange([...photos, ...picked.photos], picked.error);
  }

  const shown = [
    ...savedUrls.map(url => ({
      uri: getImageUrl(url) ?? url,
      remove: () => onRemoveSaved?.(url),
    })),
    ...photos.map(photo => ({
      uri: photo.uri,
      remove: () => onChange(photos.filter(other => other !== photo)),
    })),
  ];
  return (
    <View style={styles.box}>
      <Text style={styles.label}>
        {label} ({shown.length}/{max}장)
      </Text>
      {shown.length > 0 && (
        <View style={styles.photos}>
          {shown.map(({ uri, remove }, index) => (
            <View key={uri} style={styles.item}>
              <Image
                accessible
                accessibilityLabel={`고른 사진 ${index + 1}`}
                source={imageSource(uri)}
                style={styles.photo}
              />
              <LinkText label={`사진 ${index + 1} 빼기`} onPress={remove}>
                빼기
              </LinkText>
            </View>
          ))}
        </View>
      )}
      {left > 0 && (
        <Button
          title={picking ? '불러오는 중...' : '사진 고르기'}
          kind="line"
          disabled={picking}
          onPress={add}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  item: { alignItems: 'center', gap: 6 },
  photo: {
    width: 88,
    height: 88,
    borderRadius: 4,
    backgroundColor: colors.soft,
  },
});
