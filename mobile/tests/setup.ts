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
