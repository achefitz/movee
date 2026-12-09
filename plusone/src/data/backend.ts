import type {
  Group, InvitePreview, Me, Message, Movie, NewGroupInput, ReportReason, ShowtimeDetail, ShowtimeWithGroups, Theater,
} from '../lib/types';

/**
 * Everything the screens need from the server. `supabaseBackend` is the real one;
 * `mockBackend` runs in memory so the app can be clicked through with no keys.
 */
export interface Backend {
  readonly kind: 'supabase' | 'mock';

  // Catalog
  listMovies(): Promise<Movie[]>;
  listTheaters(): Promise<Theater[]>;
  /** Showtimes for one movie over the next few days, with group counts. */
  listShowtimes(movieId: string): Promise<ShowtimeWithGroups[]>;
  getShowtime(id: string): Promise<ShowtimeDetail>;

  // Groups
  /** Public groups for upcoming showtimes, optionally narrowed. Excludes ones you're in when `excludeMine`. */
  listGroups(filter: { showtimeId?: string; dayKey?: string; excludeMine?: boolean }): Promise<Group[]>;
  myGroups(): Promise<Group[]>;
  getGroup(id: string): Promise<Group>;
  createGroup(input: NewGroupInput): Promise<string>;
  joinGroup(id: string, inviteCode?: string): Promise<'approved' | 'pending'>;
  respondToRequest(groupId: string, userId: string, approve: boolean): Promise<void>;
  leaveGroup(id: string): Promise<void>;
  setSeat(groupId: string, seat: string | null): Promise<void>;
  previewInvite(code: string): Promise<InvitePreview | null>;

  // Chat
  listMessages(groupId: string): Promise<Message[]>;
  sendMessage(groupId: string, body: string): Promise<void>;
  /** Calls `onChange` when a message arrives; returns an unsubscribe function. */
  subscribeMessages(groupId: string, onChange: () => void): () => void;

  // Safety
  blockUser(userId: string): Promise<void>;
  reportUser(input: { userId: string; groupId?: string; reason: ReportReason; details?: string }): Promise<void>;

  // You + verification
  getMe(): Promise<Me | null>;
  sendPhoneCode(phone: string): Promise<void>;
  confirmPhoneCode(phone: string, code: string): Promise<void>;
  /** Starts the ID + selfie check. Returns a hosted-flow URL to open, or null if the check runs inline (mock). */
  startIdCheck(): Promise<{ url: string | null }>;
}

/** Errors the server raises, mapped to copy people can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const map: Record<string, string> = {
    verification_required: 'Get verified to join or start groups.',
    group_full: 'This group just filled up.',
    group_not_found: 'This group is no longer available.',
    showtime_started: 'This showtime has already started.',
    showtime_unavailable: 'This showtime is no longer available.',
    already_in_group_for_showtime: 'You’re already in a group for this showtime.',
    cannot_join: 'You can’t join this group.',
    not_host: 'Only the host can do that.',
  };
  const key = Object.keys(map).find((k) => msg.includes(k));
  return key ? map[key] : 'Something went wrong. Try again.';
}
