import { PASSWORD_HINT } from '../lib/identity';
import { Field } from './ui';

type Props = {
  label?: string;
  value: string;
  error?: string;
  onChangeText: (value: string) => void;
};

// 새 비밀번호를 정하는 칸
export const NewPasswordField = ({
  label = '새 비밀번호',
  ...props
}: Props) => (
  <Field
    {...props}
    label={label}
    hint={PASSWORD_HINT}
    secureTextEntry
    autoCapitalize="none"
    autoComplete="new-password"
    textContentType="newPassword"
    // iPhone이 추천하는 암호도 같은 규칙으로 만들게 한다.
    passwordRules="minlength: 8; maxlength: 16; required: lower; required: upper; required: digit; required: [-];"
    maxLength={16}
  />
);
