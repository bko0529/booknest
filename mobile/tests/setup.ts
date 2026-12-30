// 휴대폰에만 있는 기능은 테스트에서 가짜로 바꾼다.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

// 보안 저장소: 테스트마다 비어 있는 상태로 시작한다.
jest.mock('react-native-keychain', () => {
  let saved: false | { username: string; password: string } = false;
  return {
    ACCESSIBLE: {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly',
    },
    getGenericPassword: jest.fn(async () => saved),
    setGenericPassword: jest.fn(async (username: string, password: string) => {
      saved = { username, password };
    }),
    resetGenericPassword: jest.fn(async () => {
      saved = false;
    }),
  };
});

// 카메라: 화면에는 아무것도 그리지 않는다. 테스트에서 onReadCode를 직접 부른다.
jest.mock('react-native-camera-kit', () => ({ Camera: () => null }));
jest.mock('../src/lib/camera', () => ({
  askCamera: jest.fn(async () => true),
}));

// 사진첩: 아이폰처럼 늘 같은 사진 한 장을 고른다.
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(async () => ({
    assets: [
      {
        uri: 'file:///photo.jpg',
        type: 'image/jpg',
        fileName: 'photo.jpg',
        fileSize: 1000,
      },
    ],
  })),
}));

// 문장 카드: 이미지로 만든 것처럼 파일 주소를 주고, 공유 창은 열지 않는다.
jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(async () => 'file:///sentence-card.png'),
}));
jest.mock('react-native-share', () => ({
  __esModule: true,
  default: { open: jest.fn(async () => ({ success: true })) },
}));

// Node의 FormData는 휴대폰의 사진(uri)을 담지 못해서 React Native의 것을 쓴다.
// eslint-disable-next-line @react-native/no-deep-imports
const NativeForm = require('react-native/Libraries/Network/FormData').default;
Object.assign(globalThis, { FormData: NativeForm });
