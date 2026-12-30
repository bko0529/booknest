import { getApiUrl, getImageUrl, toQuery } from '../src/lib/api';

test('앱 코드를 내려받은 컴퓨터를 API 서버로 쓴다', () => {
  expect(getApiUrl('http://192.168.0.10:8081/index.bundle')).toBe(
    'http://192.168.0.10:4000',
  );
  expect(getApiUrl('http://10.0.2.2:8081/index.bundle')).toBe(
    'http://10.0.2.2:4000',
  );
  expect(getApiUrl('file:///main.jsbundle')).toBe('http://localhost:4000');
});

test('검색 조건을 주소로 바꾸고 빈 값은 뺀다', () => {
  expect(
    toQuery([
      ['query', ' 달빛 & 별 '],
      ['minPrice', ''],
      ['types', 'NEW'],
      ['types', 'MEMBER'],
    ]),
  ).toBe(`query=${encodeURIComponent('달빛 & 별')}&types=NEW&types=MEMBER`);
});

test('앱에서 열 수 있는 그림 주소만 쓴다', () => {
  expect(getImageUrl('/api/images/a.jpg')).toMatch(
    /^http:\/\/.+:4000\/api\/images\/a\.jpg$/,
  );
  expect(getImageUrl('https://example.com/a.jpg')).toBe(
    'https://example.com/a.jpg',
  );
  expect(getImageUrl('/covers/a.svg')).toBeNull();
  expect(getImageUrl(null)).toBeNull();
});
