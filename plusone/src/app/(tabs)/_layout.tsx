import { useEffect } from 'react';
import { Tabs } from 'expo-router/tabs';
import { backend } from '../../data';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, View, type ColorValue } from 'react-native';
import { TabIcon, type TabIconName } from '../../components/icons';
import { useChats, useChatsLive, useFriendPlans, useFriends, useMe, useMyGroups } from '../../data/hooks';
import { color, font } from '../../lib/theme';
import { hasAccount } from '../../lib/types';

/**
 * Tab icon with a count. Drawn here rather than with tabBarBadge, whose fade-in animation can get
 * stuck invisible on web.
 */
const icon = (name: TabIconName, count = 0) => ({ color: c }: { color: ColorValue }) => (
  <View>
    <TabIcon name={name} color={String(c)} />
    {count > 0 && (
      <View style={{
        position: 'absolute', top: -5, left: 13, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
        backgroundColor: color.acc, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color.tabBar,
      }}>
        <Text style={{ color: color.accInk, fontFamily: font.bold, fontSize: 10, lineHeight: 12 }}>{count > 9 ? '9+' : count}</Text>
      </View>
    )}
  </View>
);
// Movies sits in the middle of the bar but is still where the app opens.
export const unstable_settings = { initialRouteName: 'index' };

const label = (title: string, count: number) => (count ? `${title}, ${count} new` : title);

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const me = useMe().data;
  const signedIn = !!me && hasAccount(me);
  useChatsLive(signedIn);
  // Publish this device's chat key as soon as you're signed in, so friends can message you.
  useEffect(() => { if (signedIn) backend.prepareChat().catch(() => {}); }, [signedIn, me?.id]);
  // Groups: invites you haven't answered, plus people asking to join groups you host.
  const invites = useFriendPlans().data?.filter((p) => p.invitedYou && !p.group.myStatus).length ?? 0;
  const joinRequests = (useMyGroups().data ?? [])
    .filter((g) => g.hostId === me?.id)
    .reduce((n, g) => n + g.members.filter((m) => m.status === 'pending').length, 0);
  const groupNews = invites + joinRequests;
  const unreadChats = useChats().data?.filter((t) => t.unread).length ?? 0;
  const friendRequests = useFriends().data?.filter((f) => f.state === 'incoming').length ?? 0;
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
      <Tabs.Screen name="chats" options={{ title: 'Chats', tabBarIcon: icon('chats', unreadChats), tabBarAccessibilityLabel: label('Chats', unreadChats) }} />
      <Tabs.Screen name="groups" options={{ title: 'My Groups', tabBarIcon: icon('groups', groupNews), tabBarAccessibilityLabel: label('My Groups', groupNews) }} />
      <Tabs.Screen name="index" options={{ title: 'Movies', tabBarIcon: icon('movies') }} />
      <Tabs.Screen name="friends" options={{ title: 'Friends', tabBarIcon: icon('friends', friendRequests), tabBarAccessibilityLabel: label('Friends', friendRequests) }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('profile') }} />
    </Tabs>
  );
}
