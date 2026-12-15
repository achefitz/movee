// Domain types the screens use. Both backends map their rows into these.

export type JoinMode = 'open' | 'approval';
export type Visibility = 'public' | 'private';
export type MemberStatus = 'pending' | 'approved' | 'declined' | 'left' | 'removed';
export type ReportReason = 'harassment' | 'unsafe' | 'spam' | 'fake_profile' | 'no_show' | 'other';

export type Movie = {
  id: string;
  title: string;
  genre: string | null;
  rating: string | null;
  runtimeMin: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  /** Older film back in theaters (shown as "Back in theaters"). */
  rerelease?: boolean;
  colorA: string;
  colorB: string;
};

export type Theater = {
  id: string;
  name: string;
  neighborhood: string;
  city: string | null;
  state: string | null;
  /** IANA time zone, e.g. "America/Chicago". Showtimes display in it. */
  tz: string;
  ticketUrl: string | null;
};

/** A theater near the ZIP you entered, with straight-line distance. */
export type NearbyTheater = { theater: Theater; miles: number };

export type Showtime = {
  id: string;
  movieId: string;
  theaterId: string;
  startsAt: string; // ISO
  format: string;
  purchaseUrl: string | null;
  soldOut: boolean;
};

export type ShowtimeDetail = Showtime & { movie: Movie; theater: Theater };

export type Person = {
  id: string;
  firstName: string;
  lastInitial: string | null;
  avatarColor: string;
  moviesSeen: number;
  /** Lower case, no "@". Null for people who haven't finished signing up. */
  username: string | null;
};

export type Member = { person: Person; status: MemberStatus; seat: string | null };

export type Group = {
  id: string;
  showtime: ShowtimeDetail;
  hostId: string;
  visibility: Visibility;
  joinMode: JoinMode;
  capacity: number;
  note: string | null;
  /** Only members get the invite link. */
  inviteCode: string | null;
  /** Friends a member has invited (shown to members, so nobody gets invited twice). */
  invitedIds: string[];
  /** Approved members first, host first among them. Pending requests are visible to the host only. */
  members: Member[];
  /** The signed-in user's status in this group, if any. */
  myStatus: MemberStatus | null;
};

export type Message = {
  id: string;
  groupId: string;
  userId: string | null;
  authorName: string;
  kind: 'text' | 'system';
  body: string;
  createdAt: string;
};

/** A conversation on the Chats tab: a group you're in, or one-on-one with a friend. */
export type ChatThread = {
  kind: 'group' | 'dm';
  /** The group id, or the other person's id. */
  id: string;
  /** Set for one-on-one chats. */
  person?: Person;
  /** Set for group chats. */
  group?: Group;
  last: { body: string; authorName: string; mine: boolean; createdAt: string } | null;
  /** The newest message is someone else's and arrived after you last opened the chat. */
  unread: boolean;
  /** When the newest message was sent (or the group was joined, if nobody's written yet); newest first. */
  activityAt: string;
};

export type Me = Person & {
  /** The email you sign in with; null when signed out. Never shown to anyone else. */
  email: string | null;
  stubsTier: 'insider' | 'premiere' | 'a_list' | null;
  topMovieIds: string[];
  /** Name from the sign-in provider (Google), to prefill the profile form. Never shown to others. */
  suggestedName?: { first: string; last: string } | null;
};

/** The host picks the film, the AMC theater and the time they're going (checked on AMC). */
export type NewGroupInput = {
  movieId: string;
  theaterId: string;
  /** ISO time; the wall-clock time the host entered, in the theater's time zone. */
  startsAt: string;
  capacity: number;
  joinMode: JoinMode;
  visibility: Visibility;
  note: string;
};

/** Where you stand with someone: friends, or a request one of you sent. */
export type FriendState = 'friends' | 'outgoing' | 'incoming';
export type Friend = { person: Person; state: FriendState };

/** A friend's upcoming group you can see: theirs if it's private, or a public one they're in. */
export type FriendPlan = { friend: Person; group: Group; invitedYou: boolean };

/** Whose friend link this is, and where you stand with them ('self' if it's your own). */
export type FriendLinkPreview = { person: Person; state: FriendState | 'self' | null };

export type InvitePreview = { groupId: string; showtime: ShowtimeDetail; hostName: string; memberCount: number; capacity: number };

export const approvedMembers = (g: Group) => g.members.filter((m) => m.status === 'approved');
export const displayName = (p: Pick<Person, 'firstName' | 'lastInitial'>) =>
  p.lastInitial ? `${p.firstName} ${p.lastInitial}.` : p.firstName || 'Member';

/** Has a PlusOne account: signed in with a first name and a username. What joining, hosting and adding friends need. */
export const hasAccount = (me: Me | null | undefined) => !!me?.email && !!me.firstName && !!me.username;

/** Someone found by username, and where you stand with them ('self' if it's you). */
export type UserSearchResult = { person: Person; state: FriendState | 'self' | null };

/** "@Cal.S " → "cal.s"; the rule the server uses. */
export const normalizeUsername = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
