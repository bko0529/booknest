import {
  type StaticScreenProps,
  useNavigation,
} from '@react-navigation/native';
import { StyleSheet, Text } from 'react-native';
import { LoginRequired } from '../components/LoginRequired';
import { ProductForm } from '../components/ProductForm';
import { FormScreen, LoadError, Loading } from '../components/ui';
import type { MyProduct } from '../lib/types';
import { useLoad } from '../lib/use-load';
import { colors } from '../theme';

type Props = StaticScreenProps<{ id: number }>;

export const EditProductScreen = ({ route }: Props) => (
  <LoginRequired>
    <EditProduct id={route.params.id} />
  </LoginRequired>
);

// 결제를 시작했거나 숨긴 상품이면 서버가 고칠 수 없는 까닭을 알려준다.
function EditProduct({ id }: { id: number }) {
  const navigation = useNavigation();
  const {
    data: product,
    error,
    reload,
  } = useLoad<MyProduct>(`/api/member-products/${id}`);
  return (
    <FormScreen>
      {product ? (
        <>
          <Text style={styles.title}>{product.title}</Text>
          <ProductForm
            listPrice={product.listPrice}
            target={{ product }}
            onSaved={navigation.goBack}
          />
        </>
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
});
