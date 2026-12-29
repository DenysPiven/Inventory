// Turns data/log.txt into data/library.json. Run: node scripts/build.mjs
// Matches found once are kept in data/matches.json, so a title never silently changes.
import { readFile, writeFile } from 'node:fs/promises';
import { parseLog } from './parse-log.mjs';
import { pool, resolveTitle, fetchMeta, fetchWikidata, isRussian } from './sources.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const path = (name) => new URL(`../data/${name}`, import.meta.url);
const readJson = async (name, fallback) => JSON.parse(await readFile(path(name), 'utf8').catch(() => JSON.stringify(fallback)));

const entries = parseLog(await readFile(path('log.txt'), 'utf8'));
const matches = await readJson('matches.json', {});
const keyOf = (e) => `${e.title} (${e.year})${e.series ? ' [series]' : ''}${e.id ? ` ${e.id}` : ''}`;

const missing = [...new Map(entries.map((e) => [keyOf(e), e]))].filter(([key]) => !matches[key]);
console.log(`${entries.length} entries, ${missing.length} titles to match`);
const saveMatches = () => {
  const sorted = Object.fromEntries(Object.entries(matches).sort(([a], [b]) => (a < b ? -1 : 1)));
  return writeFile(path('matches.json'), JSON.stringify(sorted, null, 1) + '\n');
};
// IMDb limits the request rate, so titles are matched one by one.
for (const [key, entry] of missing) {
  const match = await resolveTitle(entry);
  if (!match) {
    console.warn(`NO MATCH  ${key}`);
    continue;
  }
  if (match.score < 14) console.warn(`CHECK     ${key} -> ${match.name} (${match.year}) ${match.kind} ${match.id}`);
  delete match.score;
  matches[key] = match;
  await saveMatches();
  await sleep(400);
}
for (const key of Object.keys(matches)) if (!entries.some((e) => keyOf(e) === key)) delete matches[key];
await saveMatches();

// One record per IMDb id, with every viewing attached to it.
const titles = new Map();
for (const e of entries) {
  const match = matches[keyOf(e)];
  if (!match) continue;
  const t = titles.get(match.id) ?? { id: match.id, ...match, series: e.series, log: [] };
  t.log.push(e);
  titles.set(match.id, t);
}

const previous = new Map((await readJson('library.json', { titles: [] })).titles.map((t) => [t.id, t]));
const meta = new Map();
const loadMeta = (list) => pool(list, 6, async ([id, series]) => {
  const m = await fetchMeta(id, series).catch((err) => console.warn(err.message));
  if (m) meta.set(id, m);
  else console.warn(`NO META   ${id} ${titles.get(id)?.name ?? ''}`);
});
await loadMeta([...titles.values()].map((t) => [t.id, t.series]));
const { ukTitles, next, origin } = await fetchWikidata([...titles.keys()]);
const overrides = await readJson('overrides.json', {});
const today = new Date().toISOString().slice(0, 10);

// Which seasons an entry covers, with the number of episodes seen in each.
function covered(entry, seasons) {
  const size = (n) => seasons[n]?.episodes ?? 0;
  const out = {};
  if (entry.absolute) {
    let left = entry.absolute;
    for (const n of Object.keys(seasons).map(Number).sort((a, b) => a - b)) {
      if (left <= 0) break;
      out[n] = Math.min(left, size(n));
      left -= out[n];
    }
    return out;
  }
  for (const n of entry.seasons ?? []) out[n] = size(n);
  for (const [n, [from, to]] of Object.entries(entry.partial ?? {})) out[n] = to - from + 1;
  return out;
}

// Wikidata labels sometimes carry a disambiguation suffix such as "(фільм)".
const cleanLabel = (label) => label?.replace(/ \([^)]*(фільм|серіал|аніме)[^)]*\)$/, '');

// Anime is animation made in Japan in Japanese. IMDb also names Japan for many Hollywood cartoons.
function isAnime(id, m) {
  const { countries, languages } = origin[id] ?? {};
  if (!countries) return /^Japan/.test(m.country ?? '');
  return /JP/.test(countries) && (!languages || /\bja\b/.test(languages));
}

function build(t) {
  const m = meta.get(t.id) ?? {};
  const o = overrides[t.id] ?? {};
  const old = previous.get(t.id) ?? {};
  const seasons = m.seasons ?? {};
  const isPlan = (e) => e.date === 'planned';
  let seen = t.log.filter((e) => !isPlan(e));
  if (seen.some((e) => e.date !== 'undated')) seen = seen.filter((e) => e.date !== 'undated');

  // Every episode counts towards the watching time only once, at its first viewing.
  const counted = {};
  const byDate = (d) => (d === 'undated' ? '' : d);
  const fresh = new Map([...seen].sort((a, b) => byDate(a.date).localeCompare(byDate(b.date)) || a.order - b.order).map((e, i) => {
    if (!e.series) return [e, i === 0 ? 1 : 0];
    if (e.recap) return [e, 0];
    let added = 0;
    for (const [n, c] of Object.entries(covered(e, seasons))) {
      added += Math.max(0, c - (counted[n] ?? 0));
      counted[n] = Math.max(counted[n] ?? 0, c);
    }
    return [e, added];
  }));

  const views = seen.map((e) => {
    const v = { date: e.date, order: e.order };
    if (e.recap) v.recap = true;
    const cover = covered(e, seasons);
    if (e.series) {
      v.seasons = Object.keys(cover).map(Number);
      const episodes = Object.values(cover).reduce((a, b) => a + b, 0);
      if (episodes) v.episodes = episodes;
      const cut = Object.entries(e.partial ?? {});
      if (cut.length) v.cut = Object.fromEntries(cut);
      if (e.absolute) v.upTo = e.absolute;
    }
    v.first = fresh.get(e);
    if (e.note) v.note = e.note;
    return v;
  });

  // Times seen = how often the most watched season (or the film) was seen.
  const perSeason = {};
  for (const v of views) for (const n of v.seasons ?? []) perSeason[n] = (perSeason[n] ?? 0) + 1;
  const times = t.series ? Math.max(views.length ? 1 : 0, ...Object.values(perSeason)) : views.length;

  const out = {
    id: t.id,
    en: o.en ?? t.log[0].title,
    uk: o.uk ?? cleanLabel(ukTitles[t.id]) ?? old.uk,
    year: t.year,
    series: t.series || undefined,
    poster: t.poster,
    rating: m.rating ?? old.rating,
    expected: m.rating ?? old.rating ? undefined : o.expected,
    runtime: o.runtime ?? m.runtime ?? old.runtime,
    genres: m.genres?.length ? m.genres : old.genres ?? [],
    anime: (o.anime ?? (m.genres ? m.genres.includes('Animation') && isAnime(t.id, m) : old.anime)) || undefined,
    favourite: t.log.some((e) => e.favourite) || undefined,
    myRating: t.log.find((e) => e.myRating !== undefined)?.myRating,
    unsure: t.log.some((e) => e.unsure) || undefined,
    times,
    views,
  };
  if (t.series) {
    const aired = Object.values(seasons).map((s) => s.dates.filter((d) => d && d <= today).length).filter(Boolean);
    if (aired.length) out.total = { seasons: aired.length, episodes: aired.reduce((a, b) => a + b, 0) };
  }
  if (t.log.some(isPlan)) out.planned = t.log.filter(isPlan).flatMap((e) => e.seasons ?? []);

  if (t.series && (views.length || out.planned)) {
    const best = {};
    for (const e of seen) for (const [n, c] of Object.entries(covered(e, seasons))) best[n] = Math.max(best[n] ?? 0, c);
    const last = Math.max(0, ...Object.keys(best).map(Number));
    const news = [];
    for (const [n, s] of Object.entries(seasons)) {
      if (Number(n) < last || (o.ignoreSeasons ?? []).includes(Number(n))) continue;
      const aired = s.dates.filter((d) => d && d <= today).length;
      const left = aired - (best[n] ?? 0);
      // Dates of the coming episodes let the page tell a finished season from one that is still airing.
      const ahead = s.dates.filter((d) => d > today).sort();
      const undated = s.dates.filter((d) => !d).length;
      const rest = { ahead: ahead.length ? ahead : undefined, undated: undated || undefined };
      if (left > 0 && !(Number(n) === last && seen.some((e) => e.seasons?.includes(last)))) {
        news.push({ season: Number(n), left, total: s.episodes, date: s.dates.filter((d) => d && d <= today).sort().at(-1), ...rest });
      } else if (ahead.length) news.push({ season: Number(n), soon: ahead[0], total: s.episodes, ...rest });
    }
    if (news.length) out.fresh = news;
    if (m.status === 'Ended') out.ended = true;
  }
  return out;
}
const library = [...titles.values()].map(build);

// Sequels of seen films that are not in the log yet.
const sequelIds = new Map();
for (const t of library) {
  if (!t.views.length || t.series) continue;
  for (const id of [...(next[t.id] ?? []), ...(overrides[t.id]?.next ?? [])]) if (!titles.has(id) && !overrides[id]?.skip) sequelIds.set(id, t.id);
}
const known = new Map((await readJson('library.json', { sequels: [] })).sequels?.map((s) => [s.id, s]));
const sequels = [];
for (const [id, after] of sequelIds) {
  let s = known.get(id);
  if (!s?.poster) {
    const found = await resolveTitle({ id });
    await sleep(400);
    if (!found || !['movie', 'tvMovie', 'video'].includes(found.kind)) continue;
    s = { id, en: found.name, year: found.year, poster: found.poster };
  }
  const m = await fetchMeta(id, false).catch(() => null);
  sequels.push({ ...s, after, rating: m?.rating ?? s.rating, released: m?.released ?? s.released ?? (s.year && s.year <= Number(today.slice(0, 4)) ? String(s.year) : null) });
}
const { ukTitles: ukSequels, origin: sequelOrigin } = await fetchWikidata(sequels.map((s) => s.id));
sequels.splice(0, sequels.length, ...sequels.filter((s) => !isRussian(sequelOrigin[s.id])));
for (const s of sequels) s.uk = overrides[s.id]?.uk ?? cleanLabel(ukSequels[s.id]) ?? s.uk;

// Suggestions from data/recommendations.json. A title leaves the list once it is in the log.
const suggested = (await readJson('recommendations.json', [])).filter((r) => !titles.has(r.id));
const shown = new Map((await readJson('library.json', {})).recommendations?.map((r) => [r.id, r]));
Object.assign(origin, (await fetchWikidata(suggested.map((r) => r.id))).origin);
const recommendations = (await pool(suggested, 3, async (r) => {
  const old = shown.get(r.id) ?? {};
  const found = old.poster ? old : await resolveTitle({ id: r.id }).catch(() => null);
  const m = await fetchMeta(r.id, r.series).catch(() => null);
  if (!found && !m) return console.warn(`NO DATA   ${r.id} ${r.en}`);
  const aired = Object.values(m?.seasons ?? {}).map((s) => s.dates.filter((d) => d && d <= today).length).filter(Boolean);
  const genres = m?.genres?.length ? m.genres : old.genres ?? [];
  return {
    ...r,
    year: found?.year,
    poster: found?.poster,
    rating: m?.rating ?? old.rating,
    runtime: r.runtime ?? m?.runtime ?? old.runtime,
    genres,
    anime: (r.anime ?? (m ? genres.includes('Animation') && isAnime(r.id, m) : old.anime)) || undefined,
    total: aired.length ? { seasons: aired.length, episodes: aired.reduce((a, b) => a + b, 0) } : old.total,
  };
})).filter(Boolean);

const top = await readJson('top.json', null);
if (top) {
  const picked = new Set(suggested.map((r) => r.id));
  top.titles = top.titles.filter((x) => !titles.has(x.id) && !picked.has(x.id) && !overrides[x.id]?.skip);
  await writeFile(path('top.json'), JSON.stringify(top).replaceAll('{"id"', '\n{"id"') + '\n');
}

await writeFile(path('library.json'), JSON.stringify({ updated: today, titles: library, sequels, recommendations }, null, 0).replaceAll('{"id"', '\n{"id"') + '\n');
console.log(`${library.length} titles, ${library.filter((t) => t.fresh).length} with new seasons, ${sequels.length} sequels, ${recommendations.length} recommendations, ${library.filter((t) => !t.uk).length} without a Ukrainian title`);
