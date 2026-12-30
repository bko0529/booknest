import { Alert } from 'react-native';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import { canMakeCard, fitSentence } from '../src/lib/card';
import { koreanToday } from '../src/lib/format';
import {
  answerAlert,
  answers,
  calls,
  lastCall,
  open,
  press,
  saveLogin,
  text,
  type,
} from './helpers';

const book = {
  bookId: 7,
  isbn: '9788900000015',
  title: '달빛 서점의 고양이',
  author: '한지우',
  coverUrl: null,
};
const item = {
  ...book,
  status: 'READING',
  startedOn: '2026-12-01',
  finishedOn: null,
  noteCount: 1,
};
const note = {
  id: 3,
  sentence: '밤마다 책이 말을 걸었다.',
  page: 12,
  thought: '다시 읽고 싶다.',
  createdAt: '2026-12-02T00:00:00.000Z',
};
const found = {
  isbn: book.isbn,
  title: book.title,
  author: book.author,
  publisher: '북네스트',
  publishedDate: null,
  listPrice: 15000,
  coverUrl: null,
};
const list = (values: object) => ({
  body: { page: 1, pageSize: 20, ...values },
});

beforeEach(async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.mocked(Share.open).mockClear();
  await saveLogin();
  answers['/api/notifications/unread-count'] = { body: { unreadCount: 0 } };
  answers['/api/bookshelf-items'] = list({
    status: 'READING',
    counts: { READING: 1, DONE: 0 },
    items: [item],
    total: 1,
  });
  answers['/api/bookshelf-items/7'] = { body: { ...item, notes: [note] } };
  answers['/api/confirmed-books'] = list({ books: [book], total: 1 });
});
afterEach(() => jest.restoreAllMocks());

async function openShelf() {
  await open();
  await press('마이페이지');
  await press('내 책장');
}
async function openBook() {
  await openShelf();
  await press(book.title);
}

test('책장을 상태별로 보여주고, 책을 누르면 독서 기록을 연다 (FR-RD-01)', async () => {
  await openShelf();
  expect(text()).toContain('읽는 중 1');
  expect(text()).toContain('2026. 12. 01 시작');
  answers['/api/bookshelf-items'] = list({
    status: 'DONE',
    counts: { READING: 1, DONE: 0 },
    items: [],
    total: 0,
  });
  await press('다 읽음 0');
  expect(lastCall('/api/bookshelf-items')?.path).toContain('status=DONE');
  expect(text()).toContain('다 읽음으로 표시한 책이 없습니다.');
});

test('구매확정한 책이나 찾은 책을 담고 바로 기록 화면으로 간다 (FR-RD-01)', async () => {
  answers['/api/book-lookups'] = { body: { books: [found] } };
  await openShelf();
  await press('책 담기');
  expect(text()).toContain('담을 책 찾기 (ISBN 또는 제목)');
  answers['/api/bookshelf-items'] = {
    status: 409,
    body: { code: 'ALREADY_ON_SHELF', message: '이미 책장에 담은 책입니다.' },
  };
  await press(`${book.title} 읽는 중으로 담기`);
  expect(text()).toContain('이미 책장에 담은 책입니다.');
  await type('담을 책 찾기 (ISBN 또는 제목)', '달빛');
  await press('찾기');
  await press('정가 15,000원');
  answers['/api/bookshelf-items'] = { status: 201, body: { bookId: 7 } };
  await press(`${book.title} 다 읽음으로 담기`);
  expect(lastCall('/api/bookshelf-items')).toMatchObject({
    method: 'POST',
    body: { isbn: book.isbn, status: 'DONE' },
    token: 'Bearer app-token',
  });
  expect(text()).toContain('쓴 기록 1개');
});

test('읽은 상태를 바꾸면 오늘을 넣고, 다 읽은 책은 가격 비교로 간다 (FR-RD-01)', async () => {
  await openBook();
  expect(text()).not.toContain('다 읽은 책 팔기');
  await press('다 읽음');
  await type('읽기 시작한 날 (선택)', '2026');
  await press('읽은 상태 저장');
  expect(text()).toContain('날짜를 숫자 8자리로 입력해 주세요.');
  await type('읽기 시작한 날 (선택)', '20261203');
  answers['/api/bookshelf-items/7'] = {
    body: { ...item, status: 'DONE', notes: [note] },
  };
  await press('읽은 상태 저장');
  const saved = calls.find(({ method }) => method === 'PUT');
  expect(saved?.body).toEqual({
    status: 'DONE',
    startedOn: '2026-12-03',
    finishedOn: koreanToday(),
  });
  expect(text()).toContain('저장했습니다.');
  answers['/api/book-lookups'] = { body: { books: [found] } };
  await press('다 읽은 책 팔기 (가격 비교)');
  expect(lastCall('/api/book-lookups')?.path).toContain(book.isbn);
  expect(text()).toContain('다른 도서 고르기');
});

test('기록을 쓰고 고치고 지우고, 책장에서 뺀다 (FR-RD-01)', async () => {
  await openBook();
  await press('기록하기');
  expect(text()).toContain('문장이나 감상을 입력해 주세요.');
  await type('쪽수 (선택)', '3');
  await press('기록하기');
  expect(text()).toContain('쪽수는 문장과 함께 입력해 주세요.');
  await type('마음에 든 문장', ' 새 문장 ');
  answers['/api/bookshelf-items/7/notes'] = { status: 201, body: { id: 4 } };
  await press('기록하기');
  expect(lastCall('/api/bookshelf-items/7/notes')?.body).toEqual({
    sentence: '새 문장',
    page: 3,
    thought: null,
  });

  answers['/api/reading-notes/3'] = { status: 204, body: null };
  await press('2026. 12. 02에 쓴 기록 수정');
  await press('고치기');
  expect(lastCall('/api/reading-notes/3')).toMatchObject({
    method: 'PUT',
    body: { sentence: note.sentence, page: 12, thought: note.thought },
  });
  await press('2026. 12. 02에 쓴 기록 삭제');
  expect(lastCall('/api/reading-notes/3')?.method).toBe('PUT');
  await answerAlert('삭제');
  expect(lastCall('/api/reading-notes/3')?.method).toBe('DELETE');

  await press('책장에서 빼기');
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.[1]).toContain(
    '독서 기록 1개도 함께 삭제',
  );
  answers['/api/bookshelf-items/7'] = { status: 204, body: null };
  await answerAlert('책장에서 빼기');
  expect(lastCall('/api/bookshelf-items/7')?.method).toBe('DELETE');
  expect(text()).toContain('책장과 독서 기록은 나만 볼 수 있습니다.');
});

test('문장 카드에 책 제목과 저자를 넣고 휴대폰의 공유 창으로 보낸다 (FR-RD-02)', async () => {
  await openBook();
  await press('2026. 12. 02에 쓴 기록으로 문장 카드 만들기');
  for (const name of ['원고지', '달밤', '숲', '노을', '책 표지']) {
    await press(name);
    expect(text()).toContain(`${note.sentence}${book.title}${book.author}`);
  }
  await press('공유하기');
  expect(jest.mocked(captureRef).mock.calls.at(-1)?.[1]).toMatchObject({
    format: 'png',
    width: 1080,
    height: 1080,
    sizeUnit: 'px',
  });
  expect(Share.open).toHaveBeenCalledWith({
    url: 'file:///sentence-card.png',
    type: 'image/png',
    failOnCancel: false,
  });
  jest.mocked(Share.open).mockRejectedValueOnce(new Error('실패'));
  await press('공유하기');
  expect(text()).toContain('문장 카드를 공유하지 못했습니다.');
});

test('100자까지만 카드로 만들고, 긴 문장은 글자를 줄여 칸에 넣는다 (FR-RD-02)', () => {
  expect(canMakeCard('가'.repeat(100))).toBe(true);
  expect(canMakeCard('가'.repeat(101))).toBe(false);
  expect(canMakeCard(null)).toBe(false);
  expect(fitSentence('짧은 문장').size).toBe(72);
  const long = fitSentence('가나다라 '.repeat(20).trim());
  expect(long.size).toBeLessThan(72);
  // 줄을 너무 많이 바꾼 문장은 한 문단으로 잇는다.
  expect(fitSentence('가\n'.repeat(50).trim()).text).not.toContain('\n');
});
