module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['./tests/setup.ts'],
  testMatch: ['**/*.test.ts?(x)'],
  // 이 라이브러리들은 아직 변환이 필요한 코드로 배포된다.
  transformIgnorePatterns: [
    'node_modules/(?!((@react-native|react-native|@react-navigation)[^/]*)/)',
  ],
};
