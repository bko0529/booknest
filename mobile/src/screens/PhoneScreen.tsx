import { useState } from 'react';
import { Done } from '../components/Done';
import { IdentityForm } from '../components/IdentityForm';
import { LoginRequired } from '../components/LoginRequired';
import { FormScreen } from '../components/ui';
import { patchJson } from '../lib/api';

export const PhoneScreen = () => (
  <LoginRequired>
    <PhoneForm />
  </LoginRequired>
);

// 새 번호로 본인인증을 하면 전화번호가 바뀐다 (FR-UM-05).
function PhoneForm() {
  const [done, setDone] = useState(false);

  async function changePhone(verificationToken: string) {
    const result = await patchJson('/api/users/me/phone', {
      verificationToken,
    });
    if (!result.ok) return result.error.message;
    setDone(true);
  }

  if (done) return <Done>전화번호를 바꿨습니다.</Done>;
  return (
    <FormScreen>
      <IdentityForm
        purpose="CHANGE_PHONE"
        description="새 전화번호로 본인인증을 하면 번호가 바뀝니다."
        phoneLabel="새 전화번호"
        onVerified={changePhone}
      />
    </FormScreen>
  );
}
