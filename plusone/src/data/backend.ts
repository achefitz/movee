import type {
  Friend, FriendLinkPreview, FriendPlan, FriendState, Group, Visibility, InvitePreview, Me, Message, Movie, NewGroupInput, ReportReason, Showtime, ShowtimeDetail, Theater,
} from '../lib/types';

/**
 * Everything the screens need from the server. `supabaseBackend` is the real one;
 * `mockBackend` runs in memory so the app can be clicked through with no keys.
 */
export type ShowtimeFilter = { movieId?: string; theaterId?: string };
export type GroupFilter = { showtimeId?: string; movieId?: string; dayKey?: string; excludeMine?: boolean };

export interface Backend {
  readonly kind: 'supabase' | 'mock';

  // Catalog
  listMovies(): Promise<Movie[]>;
  listTheaters(): Promise<Theater[]>;
  getShowtime(id: string): Promise<ShowtimeDetail>;
  /** AMC's upcoming showtimes (from the sync) for a film, a theater, or both; soonest first. */
  listShowtimes(f: ShowtimeFilter): Promise<Showtime[]>;

  // Groups
  /** Upcoming groups you can see (public, yours, your friends'), optionally narrowed. Excludes ones you're in when `excludeMine`. */
  listGroups(filter: GroupFilter): Promise<Group[]>;
  myGroups(): Promise<Group[]>;
  getGroup(id: string): Promise<Group>;
  /** Creates the showtime if nobody has entered that film, theater and time yet. */
  createGroup(input: NewGroupInput): Promise<string>;
  joinGroup(id: string, inviteCode?: string): Promise<'approved' | 'pending'>;
  respondToRequest(groupId: string, userId: string, approve: boolean): Promise<void>;
  leaveGroup(id: string): Promise<void>;
  setSeat(groupId: string, seat: string | null): Promise<void>;
  previewInvite(code: string): Promise<InvitePreview | null>;
  /** Host only. Private: your friends see it and can join. Public: anyone on PlusOne can find it. */
  setGroupVisibility(id: string, visibility: Visibility): Promise<void>;
  /** Members invite their friends; invited friends join without approval. */
  inviteFriends(groupId: string, userIds: string[]): Promise<void>;

  // Friends
  /** Your friends plus requests either way. */
  listFriends(): Promise<Friend[]>;
  /** Upcoming groups your friends are in that you can see, soonest first. */
  friendPlans(): Promise<FriendPlan[]>;
  /** Your personal friend link's code (made on first use). Anyone who opens the link can add you. */
  myFriendCode(): Promise<string>;
  /** A new code; the old link stops working. */
  resetFriendCode(): Promise<string>;
  /** Whose link it is. Works signed out. Null if the link is unknown or was reset. */
  previewFriendLink(code: string): Promise<FriendLinkPreview | null>;
  /** Become friends with the link's owner straight away (sharing the link is their yes). */
  addFriendByLink(code: string): Promise<'friends'>;
  /** Returns 'friends' if they had already asked you. */
  addFriend(userId: string): Promise<FriendState>;
  respondToFriend(userId: string, accept: boolean): Promise<void>;
  /** Unfriend, or cancel a request you sent. */
  removeFriend(userId: string): Promise<void>;

  // Chat
  listMessages(groupId: string): Promise<Message[]>;
  sendMessage(groupId: string, body: string): Promise<void>;
  /** Calls `onChange` when a message arrives; returns an unsubscribe function. */
  subscribeMessages(groupId: string, onChange: () => void): () => void;

  // Safety
  blockUser(userId: string): Promise<void>;
  reportUser(input: { userId: string; groupId?: string; reason: ReportReason; details?: string }): Promise<void>;

  // You. Accounts are an email and a name: no password. Signing in emails you a code.
  getMe(): Promise<Me | null>;
  /** Emails a sign-in code. Creates the account the first time. */
  sendEmailCode(email: string): Promise<void>;
  /** Signs you in with the emailed code. New accounts then need setName. */
  confirmEmailCode(email: string, code: string): Promise<void>;
  /** Last step of sign-up. Only the last initial is kept. */
  setName(first: string, last: string): Promise<void>;
  signOut(): Promise<void>;
}

/** Errors the server raises, mapped to copy people can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const map: Record<string, string> = {
    verification_required: 'Create an account first.',
    'Token has expired or is invalid': 'That code didn’t work. Check it, or send a new one.',
    invalid_code: 'That code didn’t work. Check it, or send a new one.',
    'For security purposes': 'Wait a minute before asking for another code.',
    'Signups not allowed': 'New sign-ups are turned off right now.',
    'Unable to validate email address': 'That email doesn’t look right.',
    'rate limit': 'Too many tries. Wait a minute and try again.',
    invalid_name: 'Enter your first name.',
    invalid_time: 'Pick a time in the next two weeks.',
    movie_unavailable: 'This film isn’t playing anymore.',
    group_full: 'This group just filled up.',
    group_not_found: 'This group is no longer available.',
    showtime_started: 'This showtime has already started.',
    showtime_unavailable: 'This showtime is no longer available.',
    already_in_group_for_showtime: 'You’re already in a group for this showtime.',
    cannot_join: 'You can’t join this group.',
    not_host: 'Only the host can do that.',
    cannot_add: 'You can’t add this person.',
    too_many_requests: 'You’ve sent a lot of requests today. Try again tomorrow.',
  };
  const key = Object.keys(map).find((k) => msg.includes(k));
  return key ? map[key] : 'Something went wrong. Try again.';
}
