import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStaticNavigation, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from './lib/session';
import { AccountScreen } from './screens/AccountScreen';
import { AddShelfBookScreen } from './screens/AddShelfBookScreen';
import { AddressesScreen } from './screens/AddressesScreen';
import { AiBooksScreen } from './screens/AiBooksScreen';
import { BookScreen } from './screens/BookScreen';
import { BookshelfScreen } from './screens/BookshelfScreen';
import { BundleDiscountScreen } from './screens/BundleDiscountScreen';
import { BuybackRequestScreen } from './screens/BuybackRequestScreen';
import { BuybackScreen } from './screens/BuybackScreen';
import { BuybacksScreen } from './screens/BuybacksScreen';
import { CancelItemScreen } from './screens/CancelItemScreen';
import { CartScreen } from './screens/CartScreen';
import { CombinationScreen } from './screens/CombinationScreen';
import { CheckoutScreen } from './screens/CheckoutScreen';
import { DisputeItemScreen } from './screens/DisputeItemScreen';
import { DisputeScreen } from './screens/DisputeScreen';
import { DraftsScreen } from './screens/DraftsScreen';
import { EditProductScreen } from './screens/EditProductScreen';
import { FindEmailScreen } from './screens/FindEmailScreen';
import { HomeScreen } from './screens/HomeScreen';
import { InquiriesScreen } from './screens/InquiriesScreen';
import { EditInquiryScreen, NewInquiryScreen } from './screens/InquiryFormScreen';
import { InquiryScreen } from './screens/InquiryScreen';
import { LoginScreen } from './screens/LoginScreen';
import { MyShopScreen } from './screens/MyShopScreen';
import { NewProductScreen } from './screens/NewProductScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { OrderCompleteScreen } from './screens/OrderCompleteScreen';
import { OrderScreen } from './screens/OrderScreen';
import { OffersScreen } from './screens/OffersScreen';
import { OrdersScreen } from './screens/OrdersScreen';
import { PasswordScreen } from './screens/PasswordScreen';
import { PhoneScreen } from './screens/PhoneScreen';
import { PointsScreen } from './screens/PointsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { QuestionsScreen } from './screens/QuestionsScreen';
import { ReportScreen } from './screens/ReportScreen';
import { ResetPasswordScreen } from './screens/ResetPasswordScreen';
import { ReturnItemScreen } from './screens/ReturnItemScreen';
import { SalesScreen } from './screens/SalesScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SellerScreen } from './screens/SellerScreen';
import { SellCompareScreen } from './screens/SellCompareScreen';
import { SentenceCardScreen } from './screens/SentenceCardScreen';
import { SettlementAccountScreen } from './screens/SettlementAccountScreen';
import { SettlementsScreen } from './screens/SettlementsScreen';
import { ShelfBookScreen } from './screens/ShelfBookScreen';
import { ShopOrdersScreen } from './screens/ShopOrdersScreen';
import { SignupScreen } from './screens/SignupScreen';
import { SupportScreen } from './screens/SupportScreen';
import { WishlistScreen } from './screens/WishlistScreen';
import { WithdrawalScreen } from './screens/WithdrawalScreen';
import { colors } from './theme';

const styles = StyleSheet.create({
  noIcon: { display: 'none' },
  tabLabel: { fontSize: 15, fontWeight: '600' },
});

const Tabs = createBottomTabNavigator({
  screenOptions: {
    // 아이콘 없이 글자로 보여준다.
    tabBarIconStyle: styles.noIcon,
    tabBarLabelStyle: styles.tabLabel,
    tabBarLabelPosition: 'beside-icon',
  },
  screens: {
    Home: {
      screen: HomeScreen,
      options: { title: '북네스트', tabBarLabel: '홈' },
    },
    Search: {
      screen: SearchScreen,
      options: { title: '도서 검색', tabBarLabel: '검색' },
    },
    Cart: { screen: CartScreen, options: { title: '장바구니' } },
    Account: { screen: AccountScreen, options: { title: '마이페이지' } },
  },
});

const RootStack = createNativeStackNavigator({
  screenOptions: { headerBackButtonDisplayMode: 'minimal' },
  screens: {
    Tabs: { screen: Tabs, options: { headerShown: false } },
    Book: { screen: BookScreen, options: { title: '도서 상세' } },
    AiBooks: { screen: AiBooksScreen, options: { title: 'AI로 책 찾기' } },
    Seller: { screen: SellerScreen, options: { title: '판매자' } },
    Questions: { screen: QuestionsScreen, options: { title: '상품 질문' } },
    Report: { screen: ReportScreen, options: { title: '판매 글 신고' } },
    Combination: {
      screen: CombinationScreen,
      options: { title: '제일 싼 조합 찾기' },
    },
    Checkout: { screen: CheckoutScreen, options: { title: '구매' } },
    OrderComplete: {
      screen: OrderCompleteScreen,
      options: { title: '주문 완료' },
    },
    Orders: { screen: OrdersScreen, options: { title: '주문 내역' } },
    Order: { screen: OrderScreen, options: { title: '주문 상세' } },
    CancelItem: { screen: CancelItemScreen, options: { title: '구매 취소' } },
    ReturnItem: { screen: ReturnItemScreen, options: { title: '반품 요청' } },
    DisputeItem: {
      screen: DisputeItemScreen,
      options: { title: '분쟁 신고' },
    },
    Dispute: { screen: DisputeScreen, options: { title: '분쟁' } },
    Notifications: {
      screen: NotificationsScreen,
      options: { title: '알림함' },
    },
    Wishlist: { screen: WishlistScreen, options: { title: '관심 도서' } },
    Points: { screen: PointsScreen, options: { title: '적립금 내역' } },
    Addresses: { screen: AddressesScreen, options: { title: '배송지 관리' } },
    SettlementAccount: {
      screen: SettlementAccountScreen,
      options: { title: '정산 계좌' },
    },
    SellCompare: {
      screen: SellCompareScreen,
      options: { title: '팔 때 가격 비교' },
    },
    BuybackRequest: {
      screen: BuybackRequestScreen,
      options: { title: '북네스트에 팔기' },
    },
    Buybacks: { screen: BuybacksScreen, options: { title: '매입 신청 내역' } },
    Buyback: { screen: BuybackScreen, options: { title: '매입 신청 상세' } },
    MyShop: { screen: MyShopScreen, options: { title: '내 상점' } },
    NewProduct: { screen: NewProductScreen, options: { title: '판매 등록' } },
    EditProduct: {
      screen: EditProductScreen,
      options: { title: '판매 상품 수정' },
    },
    Drafts: { screen: DraftsScreen, options: { title: '여러 권 판매 준비' } },
    Offers: { screen: OffersScreen, options: { title: '받은 가격 제안' } },
    ShopOrders: { screen: ShopOrdersScreen, options: { title: '발송할 주문' } },
    BundleDiscount: {
      screen: BundleDiscountScreen,
      options: { title: '묶음 할인' },
    },
    Sales: { screen: SalesScreen, options: { title: '판매 내역' } },
    Settlements: {
      screen: SettlementsScreen,
      options: { title: '정산 내역' },
    },
    Bookshelf: { screen: BookshelfScreen, options: { title: '내 책장' } },
    AddShelfBook: { screen: AddShelfBookScreen, options: { title: '책 담기' } },
    ShelfBook: { screen: ShelfBookScreen, options: { title: '독서 기록' } },
    SentenceCard: {
      screen: SentenceCardScreen,
      options: { title: '문장 카드' },
    },
    Support: { screen: SupportScreen, options: { title: '고객센터' } },
    Inquiries: { screen: InquiriesScreen, options: { title: '내 문의 내역' } },
    Inquiry: { screen: InquiryScreen, options: { title: '문의 상세' } },
    NewInquiry: { screen: NewInquiryScreen, options: { title: '문의하기' } },
    EditInquiry: { screen: EditInquiryScreen, options: { title: '문의 수정' } },
    Profile: { screen: ProfileScreen, options: { title: '계정 정보' } },
    Password: { screen: PasswordScreen, options: { title: '비밀번호 변경' } },
    Phone: { screen: PhoneScreen, options: { title: '전화번호 변경' } },
    Withdrawal: { screen: WithdrawalScreen, options: { title: '회원 탈퇴' } },
    Login: { screen: LoginScreen, options: { title: '로그인' } },
    Signup: { screen: SignupScreen, options: { title: '회원가입' } },
    FindEmail: { screen: FindEmailScreen, options: { title: '아이디 찾기' } },
    ResetPassword: {
      screen: ResetPasswordScreen,
      options: { title: '비밀번호 재설정' },
    },
  },
});

const Navigation = createStaticNavigation(RootStack);

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.green,
    background: colors.background,
    text: colors.text,
    border: colors.line,
  },
};

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <SessionProvider>
        <Navigation theme={theme} />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

type RootStackType = typeof RootStack;

declare module '@react-navigation/native' {
  interface RootNavigator extends RootStackType {}
}
