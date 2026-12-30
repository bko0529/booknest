import { Image, StyleSheet, View } from 'react-native';
import { getImageUrl, imageSource } from '../lib/api';
import { colors } from '../theme';

// 회원이 올린 사진을 작게 나란히 보여준다.
export function Photos({ urls, label }: { urls: string[]; label: string }) {
  const images = urls.flatMap(url => getImageUrl(url) ?? []);
  if (images.length === 0) return null;
  return (
    <View style={styles.photos}>
      {images.map((uri, index) => (
        <Image
          key={uri}
          accessible
          accessibilityLabel={`${label} ${index + 1}`}
          source={imageSource(uri)}
          style={styles.photo}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  photo: {
    width: 72,
    height: 72,
    borderRadius: 4,
    backgroundColor: colors.soft,
  },
});
