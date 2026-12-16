import { Linking } from 'react-native';
import type { Chain, Theater } from './types';

/** The chains you can pick from, in the order the picker shows them. */
export const CHAINS: { id: Chain; name: string }[] = [
  { id: 'amc', name: 'AMC' },
  { id: 'regal', name: 'Regal' },
  { id: 'cinemark', name: 'Cinemark' },
  { id: 'alamo', name: 'Alamo Drafthouse' },
];
export const chainName = (c: Chain | undefined) => CHAINS.find((x) => x.id === c)?.name ?? 'the theater';
/** Short, for buttons: "Alamo" rather than "Alamo Drafthouse". */
const chainShort = (c: Chain | undefined) => (c === 'alamo' ? 'Alamo' : chainName(c));

type TicketTheater = Pick<Theater, 'ticketUrl' | 'chain' | 'name'> | null | undefined;

/**
 * Where to buy tickets: the theater's page on its chain's site (AMC's needs /showtimes), which lists
 * its times. On a phone with the chain's app, iOS and Android hand those links to the app; otherwise
 * they open in the browser. No chain has a public per-showtime link, so you pick the time there.
 * Without a link, Fandango's search for the theater.
 */
export function ticketsUrl(theater: TicketTheater) {
  const base = theater?.ticketUrl?.replace(/\/+$/, '');
  if (base) return theater?.chain === 'amc' || !theater?.chain ? `${base}/showtimes` : base;
  return theater?.name ? `https://www.fandango.com/search?q=${encodeURIComponent(theater.name)}` : 'https://www.fandango.com/';
}
export const openTickets = (theater: TicketTheater) => Linking.openURL(ticketsUrl(theater));
/** "Buy tickets on Regal ↗" */
export const buyLabel = (theater: TicketTheater, what = 'tickets') => `Buy ${what} on ${theater?.ticketUrl ? chainShort(theater?.chain) : 'Fandango'} ↗`;
/** "the Regal app", for hints. */
export const appName = (theater: TicketTheater) => (theater?.ticketUrl ? `the ${chainShort(theater?.chain)} app` : 'Fandango');

/** "AMC Lincoln Square 13" → "Lincoln Square 13", "Alamo Drafthouse Yonkers" → "Yonkers", for tight spaces. */
export const shortTheaterName = (name: string) => name.replace(/^(AMC|Regal|Cinemark|Alamo Drafthouse)\s+/, '') || name;
