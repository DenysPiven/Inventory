// Keyless public sources: IMDb title search, Cinemeta (ratings, episodes), Wikidata (Ukrainian titles, sequels).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, options = {}, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000), ...options });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === tries) throw new Error(`${url.slice(0, 120)}: ${err.message}`);
      await sleep(/HTTP 429/.test(err.message) ? 30000 * i : 1500 * i);
    }
  }
}

export async function pool(items, size, worker) {
  const queue = [...items.entries()];
  const out = [];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let next; (next = queue.shift()); ) out[next[0]] = await worker(next[1]);
  }));
  return out;
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const SERIES = ['tvSeries', 'tvMiniSeries'];
const FILMS = ['movie', 'tvMovie', 'video', 'tvSpecial', 'short', 'tvShort'];

export const suggest = async (q) =>
  ((await getJson(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json`))?.d ?? []).filter((x) => x.id.startsWith('tt'));

function score(hit, entry) {
  const kinds = entry.series ? SERIES : FILMS;
  if (!kinds.includes(hit.qid)) return -1;
  const a = norm(hit.l);
  const b = norm(entry.title);
  const diff = Math.abs((hit.y ?? 0) - entry.year);
  const title = a === b ? 10 : a.includes(b) || b.includes(a) ? 5 : 0;
  return title + (diff === 0 ? 6 : diff === 1 ? 4 : diff === 2 ? 1 : -6);
}

export async function resolveTitle(entry) {
  let best;
  if (entry.id) {
    const hit = (await suggest(entry.id)).find((x) => x.id === entry.id);
    if (hit) best = { hit, s: 20 };
  } else {
    for (const q of [`${entry.title} ${entry.year}`, entry.title]) {
      for (const hit of await suggest(q)) {
        const s = score(hit, entry);
        if (s > (best?.s ?? 0)) best = { hit, s };
      }
      if (best?.s >= 14) break;
    }
  }
  if (!best) return null;
  const { hit, s } = best;
  return { id: hit.id, name: hit.l, year: hit.y, kind: hit.qid, poster: hit.i?.imageUrl, score: s };
}

export async function fetchMeta(id, series) {
  const data = await getJson(`https://v3-cinemeta.strem.io/meta/${series ? 'series' : 'movie'}/${id}.json`);
  const meta = data?.meta;
  if (!meta?.name) return null;
  const seasons = {};
  for (const v of meta.videos ?? []) {
    if (!v.season) continue;
    const s = (seasons[v.season] ??= { episodes: 0, dates: [] });
    s.episodes++;
    s.dates.push((v.released ?? v.firstAired ?? '').slice(0, 10));
  }
  return {
    rating: Number(meta.imdbRating) || null,
    runtime: parseInt(meta.runtime) || null,
    genres: meta.genres ?? meta.genre ?? [],
    released: meta.released?.slice(0, 10) ?? null,
    status: meta.status ?? null,
    country: meta.country ?? null,
    seasons: series ? seasons : undefined,
  };
}

// Seasons and episodes that are already out.
export function airedTotal(seasons = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const aired = Object.values(seasons).map((s) => s.dates.filter((d) => d && d <= today).length).filter(Boolean);
  return aired.length ? { seasons: aired.length, episodes: aired.reduce((a, b) => a + b, 0) } : undefined;
}

export async function sparql(query) {
  const body = new URLSearchParams({ query });
  const headers = { Accept: 'application/json', 'User-Agent': 'watch-library-build/1.0' };
  const data = await getJson('https://query.wikidata.org/sparql', { method: 'POST', body, headers });
  return data.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}

// IMDb ids of Wikidata items whose Ukrainian or Russian name passes the check.
export async function wikidataIds(name, matches) {
  const api = 'https://www.wikidata.org/w/api.php?format=json&';
  const headers = { 'User-Agent': 'watch-library-build/1.0' };
  const items = new Set();
  for (const language of ['uk', 'ru']) {
    const params = new URLSearchParams({ action: 'wbsearchentities', search: name, language, uselang: language, type: 'item', limit: '20' });
    for (const x of (await getJson(api + params, { headers })).search ?? []) if (matches(x.match.text)) items.add(x.id);
  }
  if (!items.size) return [];
  const params = new URLSearchParams({ action: 'wbgetentities', ids: [...items].slice(0, 50).join('|'), props: 'claims' });
  const { entities } = await getJson(api + params, { headers });
  const ids = Object.values(entities).flatMap((e) => (e.claims?.P345 ?? []).map((c) => c.mainsnak.datavalue?.value));
  return [...new Set(ids)].filter((id) => /^tt\d+$/.test(id));
}

// Made only in Russia; Soviet and joint productions do not count. Such titles are never suggested; watched ones stay in the log.
export const isRussian = (origin) => origin?.countries.trim() === 'RU';

// Returns { ukTitles: { imdbId: title }, next: { imdbId: [imdbId, ...] } }
export async function fetchWikidata(ids) {
  const ukTitles = {};
  const next = {};
  const origin = {};
  for (let i = 0; i < ids.length; i += 150) {
    const values = ids.slice(i, i + 150).map((id) => `"${id}"`).join(' ');
    for (const r of await sparql(`SELECT ?imdb ?uk WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb; rdfs:label ?uk. FILTER(lang(?uk) = "uk") }`)) {
      if (!ukTitles[r.imdb] || r.uk.length < ukTitles[r.imdb].length) ukTitles[r.imdb] = r.uk;
    }
    for (const r of await sparql(`SELECT DISTINCT ?imdb ?nextId WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb. { ?item wdt:P156 ?n } UNION { ?n wdt:P155 ?item } ?n wdt:P345 ?nextId. }`)) {
      (next[r.imdb] ??= []).push(r.nextId);
    }
    for (const r of await sparql(`SELECT ?imdb (GROUP_CONCAT(DISTINCT ?c) AS ?countries) (GROUP_CONCAT(DISTINCT ?l) AS ?languages) WHERE { VALUES ?imdb { ${values} } ?item wdt:P345 ?imdb. OPTIONAL { ?item wdt:P495/wdt:P297 ?c } OPTIONAL { ?item wdt:P364/wdt:P424 ?l } } GROUP BY ?imdb`)) {
      origin[r.imdb] = { countries: r.countries ?? '', languages: r.languages ?? '' };
    }
  }
  return { ukTitles, next, origin };
}
