import { Tabs } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ColorValue } from 'react-native';
import { TabIcon, type TabIconName } from '../../components/icons';
import { useFriendPlans, useFriends, useMyGroups } from '../../data/hooks';
import { color, font } from '../../lib/theme';

const icon = (name: TabIconName) => ({ color: c }: { color: ColorValue }) => <TabIcon name={name} color={String(c)} />;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const mine = useMyGroups().data?.length ?? 0;
  // Friend requests plus invites you haven't answered.
  const friendNews = (useFriends().data?.filter((f) => f.state === 'incoming').length ?? 0)
    + (useFriendPlans().data?.filter((p) => p.invitedYou && !p.group.myStatus).length ?? 0);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.mute,
        tabBarStyle: {
          backgroundColor: color.tabBar, borderTopColor: color.line,
          height: 64 + insets.bottom, paddingTop: 6, paddingBottom: 8 + insets.bottom,
        },
        tabBarLabelStyle: { fontFamily: font.regular, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Movies', tabBarIcon: icon('movies') }} />
      <Tabs.Screen name="groups" options={{
        title: 'My Groups', tabBarIcon: icon('groups'),
        tabBarBadge: mine || undefined,
        tabBarBadgeStyle: { backgroundColor: color.acc, color: color.accInk, fontFamily: font.bold, fontSize: 10 },
      }} />
      <Tabs.Screen name="friends" options={{
        title: 'Friends', tabBarIcon: icon('friends'),
        tabBarBadge: friendNews || undefined,
        tabBarBadgeStyle: { backgroundColor: color.acc, color: color.accInk, fontFamily: font.bold, fontSize: 10 },
      }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
