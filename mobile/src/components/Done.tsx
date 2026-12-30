import { useNavigation } from '@react-navigation/native';
import { Button, FormScreen, Heading } from './ui';

// 변경을 마친 뒤 보여주는 안내
export function Done({ children }: { children: string }) {
  const navigation = useNavigation();
  return (
    <FormScreen>
      <Heading>{children}</Heading>
      <Button title="돌아가기" onPress={navigation.goBack} />
    </FormScreen>
  );
}
