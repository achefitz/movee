// Premium formats get their own section under each theater, like the AMC app: IMAX, Dolby Cinema,
// PRIME and the rest first, Standard last. The sync writes formats as Google lists them ("IMAX",
// "Dolby Cinema", "IMAX 70mm", "3D"…); two formats at the same minute come joined with " / ".

type Known = { match: (f: string) => boolean; blurb: string };
const KNOWN: [string, Known][] = [
  ['IMAX 70mm', { match: (f) => /imax/i.test(f) && /70\s?mm/i.test(f), blurb: 'IMAX on 70mm film' }],
  ['IMAX', { match: (f) => /imax/i.test(f), blurb: 'Huge screen, sharper picture, bigger sound' }],
  ['Dolby Cinema', { match: (f) => /dolby/i.test(f), blurb: 'Dolby Vision and Atmos, recliners' }],
  ['AMC Prime', { match: (f) => /prime/i.test(f) && !/3d/i.test(f), blurb: 'Big screen, seats that rumble' }],
  ['Large Format', { match: (f) => /large format|xl|laser/i.test(f), blurb: 'Extra-large screen' }],
  ['70mm', { match: (f) => /70\s?mm/i.test(f), blurb: 'Projected on 70mm film' }],
  ['35mm', { match: (f) => /35\s?mm/i.test(f), blurb: 'Projected on 35mm film' }],
  ['3D', { match: (f) => /3d/i.test(f), blurb: '3D glasses provided' }],
];

export const isPremium = (format: string) => !/^standard$/i.test(format.trim());

/** Where a format sorts: known premium formats in AMC's order, other specials after them, Standard last. */
function rank(format: string) {
  if (!isPremium(format)) return 1000;
  const i = KNOWN.findIndex(([, k]) => k.match(format));
  return i < 0 ? KNOWN.length : i;
}

/** One-line description for a section heading, if we know the format. */
export const formatBlurb = (format: string) => (isPremium(format) ? KNOWN.find(([, k]) => k.match(format))?.[1].blurb ?? null : null);

/** Groups showtimes into format sections, premium first. A showtime listed as "A / B" appears under both. */
export function formatSections<T extends { format: string; startsAt: string }>(times: T[]) {
  const by = new Map<string, T[]>();
  for (const t of times) {
    const parts = (t.format || 'Standard').split(' / ').map((p) => p.trim()).filter(Boolean);
    for (const p of parts.length ? parts : ['Standard']) {
      const list = by.get(p) ?? [];
      list.push(t);
      by.set(p, list);
    }
  }
  return [...by.entries()]
    .map(([format, list]) => ({ format, premium: isPremium(format), blurb: formatBlurb(format), times: list.sort((a, b) => a.startsAt.localeCompare(b.startsAt)) }))
    .sort((a, b) => rank(a.format) - rank(b.format) || a.format.localeCompare(b.format));
}
