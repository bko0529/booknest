import { useNavigation } from '@react-navigation/native';

// 알림에 담긴 웹 주소에 맞는 앱 화면을 연다. 앱에 없는 화면이면 false를 돌려준다.
export function useOpenLink(): (path: string) => boolean {
  const navigation = useNavigation();
  return path => {
    if (path === '/my-shop') navigation.navigate('MyShop');
    else if (path === '/my-shop/orders') navigation.navigate('ShopOrders');
    else if (path === '/my-shop/offers') navigation.navigate('Offers');
    else if (path.startsWith('/my-shop/settlements')) {
      const status = path.endsWith('status=HOLD') ? 'HOLD' : 'DONE';
      navigation.navigate('Settlements', { status });
    } else if (/^\/products\/\d+\/questions$/.test(path)) {
      const productId = Number(path.split('/')[2]);
      navigation.navigate('Questions', { productId });
    } else {
      const [, name, value] = path.match(/^\/([a-z/-]+)\/(\d+)$/) ?? [];
      const id = Number(value);
      if (name === 'books') navigation.navigate('Book', { id });
      else if (name === 'my-page/orders') navigation.navigate('Order', { id });
      else if (name === 'my-page/buybacks') {
        navigation.navigate('Buyback', { id });
      } else if (name === 'support/inquiries') {
        navigation.navigate('Inquiry', { id });
      } else if (name === 'disputes') navigation.navigate('Dispute', { id });
      else return false;
    }
    return true;
  };
}
