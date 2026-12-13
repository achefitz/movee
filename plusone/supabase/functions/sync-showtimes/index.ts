// Pulls the next 7 days of showtimes for AMC NYC theatres into Postgres.
// Schedule it every 30 minutes with pg_cron + pg_net, or Supabase scheduled functions.
//
// The provider is behind an interface: AMC's own API needs vendor approval, so we can
// start with a licensed aggregator and switch later without touching the app.
import { createClient } from 'npm:@supabase/supabase-js@2';

export type ProviderMovie = {
  providerId: string; title: string; genre?: string; rating?: string; runtimeMin?: number; posterUrl?: string; backdropUrl?: string; rerelease?: boolean; releaseDate?: string;
};
export type ProviderShowtime = {
  providerId: string; movieProviderId: string; theaterProviderId: string;
  startsAt: string; // ISO with offset
  format: string; purchaseUrl?: string; soldOut: boolean;
};
export interface ShowtimeProvider {
  fetch(theaterProviderIds: string[], from: Date, to: Date): Promise<{ movies: ProviderMovie[]; showtimes: ProviderShowtime[] }>;
}

// TODO: implement once a data source is chosen (AMC vendor API, or an aggregator).
const provider: ShowtimeProvider = {
  async fetch() {
    throw new Error('No showtime provider configured. Implement ShowtimeProvider in sync-showtimes/index.ts.');
  },
};

Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${Deno.env.get('CRON_SECRET')}`) {
    return new Response('unauthorized', { status: 401 });
  }
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: theaters, error } = await admin.from('theaters').select('id, provider_id');
  if (error) return new Response(error.message, { status: 500 });
  const theaterId = new Map(theaters.map((t) => [t.provider_id, t.id]));

  const from = new Date();
  const to = new Date(from.getTime() + 7 * 86_400_000);
  const { movies, showtimes } = await provider.fetch([...theaterId.keys()], from, to);

  const { data: movieRows, error: mErr } = await admin.from('movies').upsert(
    movies.map((m) => ({
      provider_id: m.providerId, title: m.title, genre: m.genre, mpaa_rating: m.rating,
      runtime_min: m.runtimeMin, poster_url: m.posterUrl, backdrop_url: m.backdropUrl,
      is_rerelease: m.rerelease ?? false, release_date: m.releaseDate,
    })),
    { onConflict: 'provider_id' },
  ).select('id, provider_id');
  if (mErr) return new Response(mErr.message, { status: 500 });
  const movieId = new Map(movieRows.map((m) => [m.provider_id, m.id]));

  const rows = showtimes
    .filter((s) => movieId.has(s.movieProviderId) && theaterId.has(s.theaterProviderId))
    .map((s) => ({
      provider_id: s.providerId, movie_id: movieId.get(s.movieProviderId), theater_id: theaterId.get(s.theaterProviderId),
      starts_at: s.startsAt, format: s.format, purchase_url: s.purchaseUrl, is_sold_out: s.soldOut,
    }));
  const { error: sErr } = await admin.from('showtimes').upsert(rows, { onConflict: 'provider_id' });
  if (sErr) return new Response(sErr.message, { status: 500 });

  return Response.json({ movies: movieRows.length, showtimes: rows.length });
});
