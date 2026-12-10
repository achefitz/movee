// Domain types the screens use. Both backends map their rows into these.

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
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

/** A showtime plus how many groups and people are going: what a showtime chip shows. */
export type ShowtimeWithGroups = Showtime & { groupCount: number; goingCount: number };

export type ShowtimeDetail = Showtime & { movie: Movie; theater: Theater };

export type Person = {
  id: string;
  firstName: string;
  lastInitial: string | null;
  avatarColor: string;
  verified: boolean;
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
  tags: string[];
  note: string | null;
  inviteCode: string | null;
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
  phoneVerified: boolean;
  verificationStatus: VerificationStatus;
  stubsTier: 'insider' | 'premiere' | 'a_list' | null;
  topMovieIds: string[];
};

export type NewGroupInput = {
  showtimeId: string;
  capacity: number;
  joinMode: JoinMode;
  visibility: Visibility;
  tags: string[];
  note: string;
};

export type InvitePreview = { groupId: string; showtime: ShowtimeDetail; hostName: string; memberCount: number; capacity: number };

export const VIBE_TAGS = [
  'Quiet during film',
  'Drinks after',
  'Dinner before',
  'Talk about it after',
  'First-timers welcome',
  'A-List members',
  'Women only',
] as const;

export const approvedMembers = (g: Group) => g.members.filter((m) => m.status === 'approved');
export const displayName = (p: Pick<Person, 'firstName' | 'lastInitial'>) =>
  p.lastInitial ? `${p.firstName} ${p.lastInitial}.` : p.firstName || 'Member';
