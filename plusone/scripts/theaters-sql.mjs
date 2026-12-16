#!/usr/bin/env node
// Every US AMC, Regal, Cinemark and Alamo Drafthouse theater, and US ZIP code centroids, as SQL for Supabase:
//   node scripts/theaters-sql.mjs <amc_theatres_us.geojson> <Gaz_zcta_national.txt> [regal_theaters.geojson cinemark.geojson alamo_drafthouse_us.geojson]
// writes supabase/theaters.sql and supabase/zips.sql. Run both in the SQL editor (or psql); safe to re-run.
//
// Theaters: All the Places (https://www.alltheplaces.xyz, CC0), spiders amc_theatres_us, regal_theaters,
// cinemark and alamo_drafthouse_us, which read each chain's own theater pages. Latest run:
// https://data.alltheplaces.xyz/runs/latest.json → <run>/output/<spider>.geojson. ZIPs: US Census Gazetteer, ZIP Code Tabulation Areas
// (public domain), https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [geojsonPath, zctaPath, ...otherChains] = process.argv.slice(2);
if (!geojsonPath || !zctaPath) {
  console.error('usage: node scripts/theaters-sql.mjs <amc_theatres_us.geojson> <Gaz_zcta_national.txt>');
  process.exit(1);
}
const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const title = (s) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bSt\b/g, 'St.');

// Time zone from state, with the splits that matter for where AMCs are.
const STATE_TZ = {
  AL: 'America/Chicago', AR: 'America/Chicago', AZ: 'America/Phoenix', CA: 'America/Los_Angeles', CO: 'America/Denver',
  CT: 'America/New_York', DC: 'America/New_York', DE: 'America/New_York', FL: 'America/New_York', GA: 'America/New_York',
  IA: 'America/Chicago', ID: 'America/Boise', IL: 'America/Chicago', IN: 'America/Indiana/Indianapolis', KS: 'America/Chicago',
  KY: 'America/New_York', LA: 'America/Chicago', MA: 'America/New_York', MD: 'America/New_York', ME: 'America/New_York',
  MI: 'America/Detroit', MN: 'America/Chicago', MO: 'America/Chicago', MS: 'America/Chicago', MT: 'America/Denver',
  NC: 'America/New_York', ND: 'America/Chicago', NE: 'America/Chicago', NH: 'America/New_York', NJ: 'America/New_York',
  NM: 'America/Denver', NV: 'America/Los_Angeles', NY: 'America/New_York', OH: 'America/New_York', OK: 'America/Chicago',
  OR: 'America/Los_Angeles', PA: 'America/New_York', RI: 'America/New_York', SC: 'America/New_York', SD: 'America/Chicago',
  TN: 'America/Chicago', TX: 'America/Chicago', UT: 'America/Denver', VA: 'America/New_York', VT: 'America/New_York',
  WA: 'America/Los_Angeles', WI: 'America/Chicago', WV: 'America/New_York', WY: 'America/Denver',
};
function tzFor(state, lat, lng) {
  if (state === 'FL' && lng < -85.0) return 'America/Chicago'; // panhandle west of the Apalachicola
  if (state === 'TX' && lng < -104.9) return 'America/Denver'; // El Paso
  if (state === 'TN' && lng > -85.3) return 'America/New_York'; // Knoxville, Chattanooga
  if (state === 'KY' && lng < -86.2) return 'America/Chicago'; // western Kentucky
  if (state === 'IN' && lat > 41.3 && lng < -86.8) return 'America/Chicago'; // NW Indiana (Chicago area)
  if (state === 'ID' && lat > 45.5) return 'America/Los_Angeles'; // northern Idaho
  if ((state === 'ND' || state === 'SD' || state === 'NE' || state === 'KS') && lng < -101) return 'America/Denver';
  return STATE_TZ[state] ?? 'America/New_York';
}

// Neighborhoods for the other chains' Manhattan theaters (by provider id); never always-synced.
const MANHATTAN_OTHER = {
  'regal-1320': 'Union Square', 'regal-1929': 'Times Square', 'regal-1412': 'Lower East Side',
  'regal-1335': 'Battery Park City', 'alamo-2103': 'Financial District',
};

// The 8 Manhattan theaters keep their neighborhoods, and are always synced.
const MANHATTAN = {
  'amc-lincoln-square-13': 'Upper West Side', 'amc-empire-25': 'Times Square', 'amc-34th-street-14': 'Herald Square',
  'amc-kips-bay-15': 'Kips Bay', 'amc-84th-street-6': 'Upper West Side', 'amc-19th-st-east-6': 'Flatiron',
  'amc-village-7': 'East Village', 'amc-magic-johnson-harlem-9': 'Harlem',
};

const { features } = JSON.parse(readFileSync(geojsonPath, 'utf8'));
const theaters = [];
for (const f of features) {
  const p = f.properties;
  const [lng, lat] = f.geometry?.coordinates ?? [];
  if (!p.website || lat === undefined) continue;
  const slug = p.website.replace(/\/+$/, '').split('/').pop();
  const prefix = slug.startsWith('amc-dine-in-') ? 'AMC DINE-IN' : slug.startsWith('amc-classic-') ? 'AMC CLASSIC' : 'AMC';
  const name = p.branch ? `${prefix} ${p.branch}${p.screen ? ` ${p.screen}` : ''}` : p.name;
  const city = p['addr:city'] ? title(p['addr:city']) : null;
  const state = p['addr:state'] ?? null;
  theaters.push({
    slug, name, city, state, lat, lng,
    zip: (p['addr:postcode'] ?? '').slice(0, 5) || null,
    address: [p['addr:street_address'] && title(p['addr:street_address']), city, state].filter(Boolean).join(', ') || null,
    neighborhood: MANHATTAN[slug] ?? [city, state].filter(Boolean).join(', '),
    tz: tzFor(state, lat, lng),
    url: p.website.replace(/\/+$/, ''),
    always: slug in MANHATTAN,
    chain: 'amc',
  });
}

// Regal, Cinemark, Alamo: ids are the chain plus its own theater number ("regal-1320"); the ticket link
// is the theater's page on the chain's site, which lists its showtimes.
const CHAIN_OF = { regal_theaters: 'regal', cinemark: 'cinemark', alamo_drafthouse_us: 'alamo' };
for (const path of otherChains) {
  for (const f of JSON.parse(readFileSync(path, 'utf8')).features) {
    const p = f.properties;
    const chain = CHAIN_OF[p['@spider']];
    const [lng, lat] = f.geometry?.coordinates ?? [];
    if (!chain || !p.website || !p.ref || lat === undefined || (p['addr:country'] && p['addr:country'] !== 'US')) continue;
    const slug = `${chain}-${p.ref}`;
    const city = p['addr:city'] ? title(p['addr:city']) : null;
    const state = p['addr:state'] ?? null;
    const name = chain === 'alamo' ? `Alamo Drafthouse ${p.branch ?? city ?? ''}`.trim() : p.name;
    theaters.push({
      slug, name, city, state, lat, lng,
      zip: (p['addr:postcode'] ?? '').slice(0, 5) || null,
      address: [p['addr:street_address'], city, state].filter(Boolean).join(', ') || null,
      neighborhood: MANHATTAN_OTHER[slug] ?? [city, state].filter(Boolean).join(', '),
      tz: tzFor(state, lat, lng),
      url: p.website.replace(/\/+$/, ''),
      always: false,
      chain,
    });
  }
}
theaters.sort((a, b) => a.slug.localeCompare(b.slug));

const tsql = `-- Generated by scripts/theaters-sql.mjs: every US AMC, Regal, Cinemark and Alamo Drafthouse theater (All the Places).
-- Existing rows keep their name and neighborhood; location, time zone and link are refreshed.
begin;
insert into public.theaters (provider_id, name, neighborhood, address, city, state, zip, lat, lng, tz, ticket_url, always_sync, chain) values
${theaters.map((t) => `  (${[t.slug, t.name, t.neighborhood, t.address, t.city, t.state, t.zip, t.lat, t.lng, t.tz, t.url, t.always, t.chain].map(q).join(', ')})`).join(',\n')}
on conflict (provider_id) do update set
  address = excluded.address, city = excluded.city, state = excluded.state, zip = excluded.zip,
  lat = excluded.lat, lng = excluded.lng, tz = excluded.tz, ticket_url = excluded.ticket_url,
  always_sync = public.theaters.always_sync or excluded.always_sync, chain = excluded.chain;
commit;
`;
writeFileSync(join(root, 'supabase/theaters.sql'), tsql);

// ZIP centroids: GEOID, ..., INTPTLAT, INTPTLONG (tab-separated, header first).
const lines = readFileSync(zctaPath, 'utf8').trim().split('\n').slice(1);
const zips = lines.map((l) => l.split('\t').map((x) => x.trim())).map((c) => [c[0], Number(c[5]), Number(c[6])])
  .filter(([z, la, lo]) => /^\d{5}$/.test(z) && Number.isFinite(la) && Number.isFinite(lo));
const chunks = [];
for (let i = 0; i < zips.length; i += 2000) {
  chunks.push(`insert into public.zip_codes (zip, lat, lng) values\n${zips.slice(i, i + 2000).map(([z, la, lo]) => `('${z}',${la},${lo})`).join(',')}\non conflict (zip) do update set lat = excluded.lat, lng = excluded.lng;`);
}
writeFileSync(join(root, 'supabase/zips.sql'), `-- Generated by scripts/theaters-sql.mjs: US ZIP code centroids (Census Gazetteer ZCTAs).\nbegin;\n${chunks.join('\n')}\ncommit;\n`);
console.log(`Wrote ${theaters.length} theaters to supabase/theaters.sql and ${zips.length} ZIPs to supabase/zips.sql`);
