import { useNavigation } from '@react-navigation/native';
import { Lines } from '../components/Lines';
import { LoginRequired } from '../components/LoginRequired';
import { Button, FormScreen, LoadError, Loading } from '../components/ui';
import { formatPhone, won } from '../lib/format';
import type { Profile } from '../lib/types';
import { useLoad, useReturn } from '../lib/use-load';

export const ProfileScreen = () => (
  <LoginRequired>
    <ProfileInfo />
  </LoginRequired>
);

// 계정 정보를 보여주고, 바꾸는 화면으로 보낸다 (FR-UM-05, FR-UM-09).
function ProfileInfo() {
  const navigation = useNavigation();
  const { data: me, error, reload } = useLoad<Profile>('/api/users/me');
  // 전화번호를 바꾸고 돌아오면 새 번호를 보여준다.
  useReturn(reload);
  if (!me) {
    return (
      <FormScreen>
        {error ? <LoadError message={error} onRetry={reload} /> : <Loading />}
      </FormScreen>
    );
  }
  return (
    <FormScreen>
      <Lines
        rows={[
          ['아이디', me.email],
          ['닉네임', me.nickname],
          ['이름', me.name],
          ['생년월일', me.birthDate.replaceAll('-', '. ')],
          ['전화번호', formatPhone(me.phone)],
          ['적립금', won(me.pointBalance)],
        ]}
      />
      <Button
        title="비밀번호 변경"
        kind="line"
        onPress={() => navigation.navigate('Password')}
      />
      <Button
        title="전화번호 변경"
        kind="line"
        onPress={() => navigation.navigate('Phone')}
      />
      {me.role === 'USER' && (
        <Button
          title="회원 탈퇴"
          kind="line"
          onPress={() => navigation.navigate('Withdrawal')}
        />
      )}
    </FormScreen>
  );
}
