import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStaticNavigation, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from './lib/session';
import { AccountScreen } from './screens/AccountScreen';
import { BookScreen } from './screens/BookScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { SearchScreen } from './screens/SearchScreen';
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
    Account: { screen: AccountScreen, options: { title: '내 정보' } },
  },
});

const RootStack = createNativeStackNavigator({
  screenOptions: { headerBackButtonDisplayMode: 'minimal' },
  screens: {
    Tabs: { screen: Tabs, options: { headerShown: false } },
    Book: { screen: BookScreen, options: { title: '도서 상세' } },
    Login: { screen: LoginScreen, options: { title: '로그인' } },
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
