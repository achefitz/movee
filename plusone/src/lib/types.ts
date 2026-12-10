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
  ticketUrl: string | null;
};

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

export type Me = Person & {
  /** Signed in with a confirmed phone number. */
  phoneVerified: boolean;
  /** Masked, e.g. "(212) •••-0147". */
  phoneLabel: string | null;
  stubsTier: 'insider' | 'premiere' | 'a_list' | null;
  topMovieIds: string[];
};

/** The host picks the film, the AMC theater and the time they're going (checked on AMC). */
export type NewGroupInput = {
  movieId: string;
  theaterId: string;
  /** ISO time; the New York wall-clock time the host entered. */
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

/** A phone contact, and the PlusOne account its number belongs to, if any. */
export type PhoneContact = { id: string; name: string; phones: string[] };
export type ContactMatch = { contact: PhoneContact; person: Person | null; state: FriendState | null };

export type InvitePreview = { groupId: string; showtime: ShowtimeDetail; hostName: string; memberCount: number; capacity: number };

export const approvedMembers = (g: Group) => g.members.filter((m) => m.status === 'approved');
export const displayName = (p: Pick<Person, 'firstName' | 'lastInitial'>) =>
  p.lastInitial ? `${p.firstName} ${p.lastInitial}.` : p.firstName || 'Member';

/** Has a PlusOne account: confirmed phone plus a first name. What joining and hosting need. */
export const hasAccount = (me: Me | null | undefined) => !!me?.phoneVerified && !!me.firstName;
