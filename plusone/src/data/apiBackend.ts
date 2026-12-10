import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Backend } from './backend';

const TOKEN_KEY = 'plusone.session';
/** How often an open group chat checks for new messages. */
const CHAT_POLL_MS = 4000;

/**
 * The real backend: the PlusOne server (server/), which runs every call against Neon as the
 * signed-in user. `baseUrl` is empty on the web build the server itself serves (same origin);
 * a phone build needs the full URL, e.g. https://plusone.onrender.com.
 */
export function createApiBackend(baseUrl: string): Backend {
  let token: string | null | undefined;
  const getToken = async () => (token === undefined ? (token = await AsyncStorage.getItem(TOKEN_KEY)) : token);
  const setToken = async (t: string | null) => {
    token = t;
    if (t) await AsyncStorage.setItem(TOKEN_KEY, t); else await AsyncStorage.removeItem(TOKEN_KEY);
  };

  async function post<T>(path: string, body: unknown): Promise<T> {
    const t = await getToken();
    const res = await fetch(`${baseUrl}/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({ error: `http_${res.status}` }));
    if (!res.ok) throw new Error(json.error ?? `http_${res.status}`);
    return json as T;
  }
  const call = async (method: string, ...args: unknown[]) => (await post<{ result: any }>(`call/${method}`, { args })).result;
  const signedIn = async (path: string, body: unknown) => setToken((await post<{ token: string }>(path, body)).token);

  return {
    kind: 'api',

    listMovies: () => call('listMovies'),
    listTheaters: () => call('listTheaters'),
    getShowtime: (id) => call('getShowtime', id),

    listGroups: (f) => call('listGroups', f),
    myGroups: () => call('myGroups'),
    getGroup: (id) => call('getGroup', id),
    createGroup: (input) => call('createGroup', input),
    joinGroup: (id, inviteCode) => call('joinGroup', id, inviteCode ?? null),
    respondToRequest: (groupId, userId, approve) => call('respondToRequest', groupId, userId, approve),
    leaveGroup: (id) => call('leaveGroup', id),
    setSeat: (groupId, seat) => call('setSeat', groupId, seat),
    previewInvite: (code) => call('previewInvite', code),
    setGroupVisibility: (id, visibility) => call('setGroupVisibility', id, visibility),
    inviteFriends: (groupId, userIds) => call('inviteFriends', groupId, userIds),

    listFriends: () => call('listFriends'),
    friendPlans: () => call('friendPlans'),
    myFriendCode: () => call('myFriendCode'),
    resetFriendCode: () => call('resetFriendCode'),
    previewFriendLink: (code) => call('previewFriendLink', code),
    addFriendByLink: (code) => call('addFriendByLink', code),
    addFriend: (userId) => call('addFriend', userId),
    respondToFriend: (userId, accept) => call('respondToFriend', userId, accept),
    removeFriend: (userId) => call('removeFriend', userId),

    listMessages: (groupId) => call('listMessages', groupId),
    sendMessage: (groupId, body) => call('sendMessage', groupId, body),
    // No live connection: check every few seconds while the chat is open.
    subscribeMessages(_groupId, onChange) {
      const timer = setInterval(onChange, CHAT_POLL_MS);
      return () => clearInterval(timer);
    },

    blockUser: (userId) => call('blockUser', userId),
    reportUser: (input) => call('reportUser', input),

    async getMe() {
      if (!(await getToken())) return null;
      const me = await call('getMe');
      if (!me) await setToken(null); // the session expired or was signed out elsewhere
      return me;
    },
    signUp: (input) => signedIn('auth/signup', input),
    signIn: (email, password) => signedIn('auth/signin', { email, password }),
    setName: (first, last) => call('setName', first, last),
    async signOut() {
      try { await post('auth/signout', {}); } finally { await setToken(null); }
    },
  };
}
