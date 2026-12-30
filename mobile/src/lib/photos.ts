import { launchImageLibrary } from 'react-native-image-picker';

export type Photo = { uri: string; type: string; name: string };
type Picked = { photos: Photo[]; error?: string };

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// 휴대폰 사진은 커서 보내기 전에 긴 쪽을 줄인다.
const MAX_SIZE = 2000;

const failed = (error: string): Picked => ({ photos: [], error });

// 휴대폰의 사진첩에서 고른다. 서버도 개수, 용량, 형식을 다시 검사한다.
export async function pickPhotos(limit: number): Promise<Picked> {
  const { didCancel, errorCode, assets } = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: limit,
    maxWidth: MAX_SIZE,
    maxHeight: MAX_SIZE,
    quality: 0.8,
    // 아이폰의 HEIC 사진을 JPG로 바꿔 받는다.
    assetRepresentationMode: 'compatible',
  });
  if (didCancel) return { photos: [] };
  if (errorCode || !assets) {
    return failed('사진을 불러오지 못했습니다. 다시 골라 주세요.');
  }
  // 고를 수 있는 수를 지키지 않는 휴대폰도 있다.
  if (assets.length > limit) {
    return failed(`사진은 ${limit}장까지 더 올릴 수 있습니다.`);
  }
  const photos: Photo[] = [];
  for (const { uri, type: given, fileName, fileSize } of assets) {
    // 아이폰에서는 표준 이름이 아닌 image/jpg로 온다.
    const type = given === 'image/jpg' ? 'image/jpeg' : given;
    if (!uri || !type || !TYPES.includes(type)) {
      return failed('사진은 JPG, PNG, WebP 파일만 올릴 수 있습니다.');
    }
    if (fileSize && fileSize > MAX_BYTES) {
      return failed('사진은 한 장에 4MB까지 올릴 수 있습니다.');
    }
    photos.push({ uri, type, name: fileName ?? 'photo' });
  }
  return { photos };
}

// 글과 사진을 함께 보낼 때 쓴다. 값이 여러 개면 같은 이름으로 여러 번 넣는다.
export function toForm(
  values: Record<string, string | string[]>,
  photos: Photo[],
): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const one of [value].flat()) form.append(name, one);
  }
  for (const photo of photos) form.append('images', photo);
  return form;
}
