import { Alert } from 'react-native';
import * as Keychain from 'react-native-keychain';
import {
  answers,
  calls,
  lastCall,
  open,
  press,
  run,
  saveLogin,
  text,
  type,
} from './helpers';

const terms = [
  { type: 'TERMS', version: '1.0', title: '이용약관', content: '제1조 목적' },
  {
    type: 'PRIVACY',
    version: '1.0',
    title: '개인정보 수집·이용 동의서',
    content: '수집 항목',
  },
];
const me = {
  id: 2,
  nickname: '책읽는이',
  role: 'USER',
  email: 'buyer@example.com',
  name: '이회원',
  birthDate: '2000-01-02',
  phone: '01012345678',
  pointBalance: 1500,
};
const address = {
  id: 5,
  recipient: '김수령',
  phone: '01012345678',
  zipcode: '00101',
  address: '달빛로 1',
  addressDetail: '101호',
  isDefault: true,
};

async function openMyPage(menu: string) {
  await saveLogin();
  await open();
  await press('마이페이지');
  await press(menu);
}
async function typePerson(phoneLabel = '전화번호') {
  await type('이름', '이회원');
  await type('생년월일', '20000102');
  await type(phoneLabel, '010-1234-5678');
}
// 확인 창에서 단추를 누른 것처럼 한다.
async function answerAlert(button: string) {
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  await run(() =>
    buttons?.find(({ text: name }) => name === button)?.onPress?.(),
  );
}

beforeEach(() => {
  answers['/api/users/me'] = { body: me };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('약관에 동의하고 본인인증을 해야 가입한다', async () => {
  answers['/api/terms'] = { body: { terms } };
  answers['/api/users'] = {
    status: 201,
    body: { nickname: '새회원', pointBalance: 1000 },
  };
  await open();
  await press('마이페이지');
  await press('회원가입');
  await press('이용약관 전체 내용 보기');
  expect(text()).toContain('제1조 목적');

  await press('가입하기');
  expect(text()).toContain('이용약관 동의가 필요합니다.');
  expect(text()).toContain('본인인증을 완료해 주세요.');
  expect(text()).toContain('입력한 내용을 다시 확인해 주세요.');
  expect(lastCall('/api/users')).toBeUndefined();

  for (const { title } of terms) await press(`${title} 동의 (필수)`);
  await type('이메일 (아이디)', 'new@example.com');
  await type('비밀번호', 'Test1234!');
  await type('닉네임', '새회원');
  await typePerson();
  await press('본인인증');
  expect(text()).toContain('본인인증 완료');
  await press('가입하기');
  expect(lastCall('/api/users')?.body).toEqual({
    email: 'new@example.com',
    password: 'Test1234!',
    nickname: '새회원',
    name: '이회원',
    birthDate: '2000-01-02',
    phone: '010-1234-5678',
    verificationToken: 'verified',
    agreements: terms.map(({ type: kind, version }) => ({
      type: kind,
      version,
    })),
  });
  expect(text()).toContain('가입 축하 적립금 1,000원을 드렸습니다.');
  await press('로그인하기');
  expect(text()).toContain('이메일 (아이디)');
});

it('인증한 뒤 전화번호를 바꾸면 다시 인증해야 한다', async () => {
  answers['/api/terms'] = { body: { terms } };
  await open();
  await press('마이페이지');
  await press('회원가입');
  await typePerson();
  await press('본인인증');
  expect(text()).toContain('본인인증 완료');
  await type('전화번호', '010-9999-9999');
  expect(text()).not.toContain('본인인증 완료');
});

it('본인인증을 하면 아이디를 가려서 보여준다', async () => {
  answers['/api/auth/find-email'] = {
    body: { maskedEmail: 'bu***@example.com' },
  };
  await open();
  await press('마이페이지');
  await press('로그인');
  await press('아이디 찾기');
  await typePerson();
  await press('본인인증');
  expect(lastCall('/api/identity-verifications')?.body.purpose).toBe(
    'FIND_EMAIL',
  );
  expect(text()).toContain('bu***@example.com');
});

it('비밀번호를 재설정하면 이 휴대폰의 로그인도 지운다', async () => {
  answers['/api/users/me/password'] = {
    status: 403,
    body: { code: 'PASSWORD_LOCKED', message: '5회 연속 잘못 입력했습니다.' },
  };
  answers['/api/auth/reset-password'] = { status: 204, body: null };
  await openMyPage('계정 정보');
  await press('비밀번호 변경');
  await type('현재 비밀번호', 'Wrong1234!');
  await type('새 비밀번호', 'Next1234!');
  await press('비밀번호 바꾸기');
  await press('비밀번호 재설정');
  await typePerson();
  await press('본인인증');
  await type('새 비밀번호', 'short');
  await press('비밀번호 바꾸기');
  expect(lastCall('/api/auth/reset-password')).toBeUndefined();
  await type('새 비밀번호', 'Next1234!');
  await press('비밀번호 바꾸기');
  expect(text()).toContain('모든 기기에서 로그아웃했습니다.');
  expect(await Keychain.getGenericPassword()).toBe(false);
});

it('계정 정보를 보여주고 본인인증을 해야 전화번호를 바꾼다', async () => {
  answers['/api/users/me/phone'] = { body: { phone: '01012345678' } };
  await openMyPage('계정 정보');
  expect(text()).toContain('2000. 01. 02');
  expect(text()).toContain('010-1234-5678');
  await press('전화번호 변경');
  await typePerson('새 전화번호');
  await press('본인인증');
  expect(lastCall('/api/users/me/phone')?.body).toEqual({
    verificationToken: 'verified',
  });
  expect(text()).toContain('전화번호를 바꿨습니다.');
});

it('정산 계좌의 은행, 계좌번호, 예금주를 확인하고 저장한다', async () => {
  const path = '/api/users/me/settlement-account';
  answers[path] = { body: { account: null } };
  answers['/api/banks'] = { body: { banks: ['국민은행', '신한은행'] } };
  await openMyPage('정산 계좌');
  await press('계좌 등록');
  expect(text()).toContain('은행을 선택해 주세요.');
  await press('신한은행');
  await type('계좌번호', '110-123-456789');
  await type('예금주', '다른이름');
  answers[path] = {
    status: 400,
    body: { code: 'ACCOUNT_HOLDER_MISMATCH', message: '예금주가 다릅니다.' },
  };
  await press('계좌 등록');
  expect(text()).toContain('예금주가 다릅니다.');
  answers[path] = { body: { account: null } };
  await type('예금주', '이회원');
  await press('계좌 등록');
  expect(lastCall(path)).toMatchObject({
    method: 'PUT',
    body: {
      bankName: '신한은행',
      accountNumber: '110-123-456789',
      accountHolder: '이회원',
    },
  });
  expect(text()).toContain('정산 계좌를 등록했습니다.');
});

it('적립금과 쌓이고 쓴 내역을 보여준다', async () => {
  const history = {
    orderId: null,
    orderNo: null,
    createdAt: '2026-12-30T01:00:00.000Z',
  };
  answers['/api/point-histories'] = {
    body: {
      balance: 1500,
      histories: [
        {
          ...history,
          id: 2,
          reason: 'USE',
          amount: -500,
          orderId: 9,
          orderNo: 'B-9',
        },
        { ...history, id: 1, reason: 'SIGNUP', amount: 2000 },
      ],
      total: 2,
      page: 1,
      pageSize: 20,
    },
  };
  await openMyPage('적립금 내역');
  expect(text()).toContain('1,500원');
  expect(text()).toContain('주문에 사용');
  expect(text()).toContain('-500원');
  expect(text()).toContain('+2,000원');
  expect(text()).toContain('주문번호 B-9');
});

it('배송지를 고치고, 확인한 뒤에만 삭제한다', async () => {
  answers['/api/addresses'] = { body: { addresses: [address] } };
  answers['/api/addresses/5'] = { status: 204, body: null };
  await openMyPage('배송지 관리');
  expect(text()).toContain('김수령 (기본 배송지)');
  await press('김수령님 배송지 수정');
  await type('상세 주소', '202호');
  await press('수정');
  expect(lastCall('/api/addresses/5')).toMatchObject({
    method: 'PUT',
    body: { recipient: '김수령', addressDetail: '202호', isDefault: true },
  });
  await press('김수령님 배송지 삭제');
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
  await answerAlert('삭제');
  expect(lastCall('/api/addresses/5')?.method).toBe('DELETE');
});

it('관심 도서의 희망 가격을 정가 이하, 100원 단위로 정한다', async () => {
  answers['/api/wishlists'] = {
    body: {
      books: [
        {
          id: 7,
          title: '달빛 서점의 고양이',
          author: '한지우',
          publisher: '북네스트',
          coverUrl: null,
          newPrice: 13500,
          newStatus: 'ON_SALE',
          usedLowestPrice: null,
          listPrice: 15000,
          targetPrice: null,
        },
      ],
    },
  };
  answers['/api/wishlists/7/target-price'] = { status: 204, body: null };
  answers['/api/wishlists/7'] = { status: 204, body: null };
  await openMyPage('관심 도서');
  expect(text()).toContain('1권 / 최대 100권');
  await press('달빛 서점의 고양이 희망 가격 정하기');
  for (const [price, message] of [
    ['0', '100원 단위로 입력해 주세요.'],
    ['9050', '100원 단위로 입력해 주세요.'],
    ['15100', '정가(15,000원)보다 높을 수 없습니다.'],
  ]) {
    await type('희망 가격 (원)', price);
    await press('저장');
    expect(text()).toContain(message);
  }
  expect(lastCall('/api/wishlists/7/target-price')).toBeUndefined();
  await type('희망 가격 (원)', '15000');
  await press('저장');
  expect(lastCall('/api/wishlists/7/target-price')?.body).toEqual({
    targetPrice: 15000,
  });
  await press('달빛 서점의 고양이 관심 도서 해제');
  expect(lastCall('/api/wishlists/7')?.method).toBe('DELETE');
});

it('남은 일이 있으면 탈퇴할 수 없다고 알린다', async () => {
  answers['/api/users/me/withdrawal-blockers'] = {
    body: { blockers: [{ code: 'ORDER', label: '처리 중인 주문', count: 2 }] },
  };
  await openMyPage('계정 정보');
  await press('회원 탈퇴');
  expect(text()).toContain('처리 중인 주문 2건');
  expect(text()).not.toContain('탈퇴하기 전에');
});

it('안내를 확인하고 한 번 더 물은 뒤 탈퇴한다', async () => {
  answers['/api/users/me/withdrawal-blockers'] = { body: { blockers: [] } };
  await openMyPage('계정 정보');
  await press('회원 탈퇴');
  expect(text()).toContain('남은 적립금 1,500원은 사라지고');
  await press('탈퇴하기');
  expect(text()).toContain('안내를 확인하고 체크해 주세요.');
  await press('위 내용을 모두 확인했습니다.');
  await press('탈퇴하기');
  expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
  answers['/api/users/me'] = { status: 204, body: null };
  await answerAlert('탈퇴');
  expect(await Keychain.getGenericPassword()).toBe(false);
  expect(text()).toContain('신간');
});
