import { Linking } from 'react-native';
import type { Theater } from './types';

/**
 * Where to buy tickets: the theater's showtimes page on amctheatres.com. On a phone with the AMC
 * app, iOS and Android hand amctheatres.com links to the app (universal / app links); otherwise it
 * opens in the browser. AMC has no public per-showtime link, so you pick the time there.
 */
export function amcShowtimesUrl(theater: Pick<Theater, 'ticketUrl'> | null | undefined) {
  const base = theater?.ticketUrl?.replace(/\/+$/, '');
  return base ? `${base}/showtimes` : 'https://www.amctheatres.com/movie-theatres/new-york-city';
}

export const openAmc = (theater: Pick<Theater, 'ticketUrl'> | null | undefined) => Linking.openURL(amcShowtimesUrl(theater));

/** "AMC Lincoln Square 13" → "Lincoln Square 13", for tight spaces. */
export const shortTheaterName = (name: string) => name.replace(/^AMC\s+/, '');
