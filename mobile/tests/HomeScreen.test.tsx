import ReactTestRenderer from 'react-test-renderer';
import { getApiUrl } from '../src/lib/api';
import { HomeScreen } from '../src/screens/HomeScreen';

async function renderHome() {
  let screen!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    screen = ReactTestRenderer.create(<HomeScreen />);
  });
  return JSON.stringify(screen.toJSON());
}

test('서버에 연결되면 테이블 수를 보여준다', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ status: 'ok', tables: 21 }),
  });
  expect(await renderHome()).toContain('서버 연결 성공 (테이블 21개)');
});

test('서버가 꺼져 있으면 안내 문구를 보여준다', async () => {
  globalThis.fetch = jest.fn().mockRejectedValue(new Error('연결 실패'));
  expect(await renderHome()).toContain('서버에 연결할 수 없습니다.');
});

test('앱 코드를 내려받은 컴퓨터를 API 서버로 쓴다', () => {
  expect(getApiUrl('http://192.168.0.10:8081/index.bundle')).toBe(
    'http://192.168.0.10:4000',
  );
  expect(getApiUrl('http://10.0.2.2:8081/index.bundle')).toBe(
    'http://10.0.2.2:4000',
  );
  expect(getApiUrl('file:///main.jsbundle')).toBe('http://localhost:4000');
});
