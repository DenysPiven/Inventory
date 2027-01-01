// Fills data/top.json with well rated movies and series that are not in the log. Run: node scripts/top.mjs
// Ratings, genres and lengths: IMDb non-commercial datasets. Ukrainian and Russian titles, cast: Wikidata.
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { airedTotal, fetchMeta, fetchWikidata, isRussian, pool, sparql } from './sources.mjs';

const FILMS = 1000;
const SERIES = 300;
const SINCE = 1980;
// Movies of these actors are added even when they are below the top.
const ACTORS = ['Leonardo DiCaprio', 'Brad Pitt', 'Tom Hanks', 'Johnny Depp', 'Robert De Niro', 'Al Pacino', 'Morgan Freeman', 'Denzel Washington',
  'Matt Damon', 'Christian Bale', 'Tom Cruise', 'Robert Downey Jr.', 'Ryan Gosling', 'Ryan Reynolds', 'Jake Gyllenhaal', 'Joaquin Phoenix', 'Hugh Jackman',
  'Keanu Reeves', 'Nicolas Cage', 'Edward Norton', 'Matthew McConaughey', 'Cillian Murphy', 'Tom Hardy', 'Robin Williams', 'Adam Sandler', 'Jack Nicholson',
  'Anthony Hopkins', 'Samuel L. Jackson', 'Bruce Willis', 'Harrison Ford', 'George Clooney', 'Russell Crowe', 'Will Smith', 'Jim Carrey', 'Steve Carell',
  'Benedict Cumberbatch', 'Andrew Garfield', 'Arnold Schwarzenegger', 'Sylvester Stallone', 'Mark Wahlberg', 'Kevin Spacey', 'Gary Oldman',
  'Scarlett Johansson', 'Natalie Portman', 'Margot Robbie', 'Emma Stone', 'Kate Winslet', 'Meryl Streep', 'Jennifer Lawrence', 'Sandra Bullock',
  'Charlize Theron', 'Cate Blanchett', 'Julia Roberts', 'Angelina Jolie', 'Amy Adams'];
// Everything with these actors is added, series and voice roles included, whatever its rating.
const EVERYTHING = ['Ella Purnell', 'Anne Hathaway', 'Rachel McAdams', 'Jenna Coleman', 'Zooey Deschanel', 'Emily Blunt', 'Jennifer Aniston', 'Amy Beth Hayes'];
// Their roles that Wikidata does not know.
const MORE_ROLES = {
  'Ella Purnell': ['tt2204080', 'tt2674454', 'tt4615318', 'tt6118426', 'tt38886307'],
  'Rachel McAdams': ['tt0293899', 'tt0298354', 'tt0337559'],
  'Jenna Coleman': ['tt1560591', 'tt2163315', 'tt14104672'],
  'Zooey Deschanel': ['tt0339882'],
  'Emily Blunt': ['tt0470929', 'tt4131800'],
  'Jennifer Aniston': ['tt0098864', 'tt0103407', 'tt0108869', 'tt4878482'],
  'Amy Beth Hayes': ['tt1405409', 'tt1459467', 'tt1744638', 'tt1942147', 'tt2299141', 'tt2310212', 'tt3762766', 'tt12759038', 'tt13387500', 'tt43630534'],
};
const UK_NAMES = { 'Amy Beth Hayes': 'Емі Бет Гейз' };
const NAMES = [...ACTORS, ...EVERYTHING];

// Every full-length cartoon of these studios is added, whatever its rating. A cartoon belongs to the first studio that matches. The ids are from Wikidata.
const STUDIOS = {
  Pixar: ['Q127552'],
  DreamWorks: ['Q500088', 'Q533547', 'Q192557'],
  Disney: ['Q1047410', 'Q2081339', 'Q1392453', 'Q191224', 'Q7414'],
};

const path = (name) => new URL(`../data/${name}`, import.meta.url);
const readJson = async (name) => JSON.parse(await readFile(path(name), 'utf8'));

async function* rows(name) {
  const res = await fetch(`https://datasets.imdbws.com/${name}.tsv.gz`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  for await (const line of createInterface({ input: Readable.fromWeb(res.body).pipe(createGunzip()), crlfDelay: Infinity })) yield line.split('\t');
}
const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const library = await readJson('library.json');
const overrides = await readJson('overrides.json');
const picked = (await readJson('recommendations.json')).map((r) => r.id);
const known = new Set([...library.titles.map((t) => t.id), ...picked, ...Object.keys(overrides).filter((id) => overrides[id].skip)]);

// The namesake with the most movies is the actor.
const actors = new Map();
for (const a of await sparql(`SELECT ?a ?en (SAMPLE(?u) AS ?uk) (COUNT(DISTINCT ?f) AS ?n) WHERE { VALUES ?en { ${NAMES.map((n) => `"${n}"@en "${n}"@mul`).join(' ')} } ?a rdfs:label ?en; wdt:P31 wd:Q5; wdt:P345 ?nm. ?f wdt:P161 ?a. OPTIONAL { ?a rdfs:label ?u. FILTER(lang(?u) = "uk") } } GROUP BY ?a ?en`)) {
  if (Number(a.n) > (actors.get(a.en)?.n ?? 0)) actors.set(a.en, { item: a.a.split('/').pop(), en: a.en, uk: a.uk ?? UK_NAMES[a.en] ?? a.en, n: Number(a.n) });
}
for (const name of NAMES) if (!actors.has(name)) console.warn(`NO ACTOR  ${name}`);
const names = [...actors.values()].sort((a, b) => a.en.localeCompare(b.en));
const place = new Map(names.map((a, i) => [a.item, i]));
const cast = {};
const everything = new Set();
const isFull = (a) => EVERYTHING.includes(a.en);
await pool([...chunks(names.filter((a) => !isFull(a)), 15), names.filter(isFull)], 3, async (part) => {
  const full = isFull(part[0]);
  for (const r of await sparql(`SELECT DISTINCT ?a ?imdb WHERE { VALUES ?a { ${part.map((a) => `wd:${a.item}`).join(' ')} } ?f ${full ? 'wdt:P161|wdt:P725' : 'wdt:P161'} ?a; wdt:P345 ?imdb. }`)) {
    (cast[r.imdb] ??= []).push(place.get(r.a.split('/').pop()));
    if (full) everything.add(r.imdb);
  }
});
for (const [i, { en }] of names.entries()) for (const id of MORE_ROLES[en] ?? []) {
  if (!cast[id]?.includes(i)) (cast[id] ??= []).push(i);
  everything.add(id);
}

const rated = new Map();
const studioOf = new Map();
for (const [studio, items] of Object.entries(STUDIOS)) {
  for (const r of await sparql(`SELECT DISTINCT ?imdb WHERE { VALUES ?s { ${items.map((q) => `wd:${q}`).join(' ')} } ?f wdt:P272 ?s; wdt:P345 ?imdb. }`)) if (!studioOf.has(r.imdb)) studioOf.set(r.imdb, studio);
}
for await (const [id, rating, votes] of rows('title.ratings')) if (everything.has(id) || Number(votes) >= (studioOf.has(id) ? 5000 : 20000)) rated.set(id, { rating: Number(rating), votes: Number(votes) });

const all = [];
for await (const [id, type, en, , adult, year, , runtime, genres] of rows('title.basics')) {
  const r = rated.get(id);
  const series = type === 'tvSeries' || type === 'tvMiniSeries';
  const cartoon = studioOf.has(id) && /Animation/.test(genres) && Number(runtime) >= 40 && ['movie', 'video', 'tvMovie'].includes(type);
  const wanted = everything.has(id) && ['movie', 'tvMovie', 'video'].includes(type);
  if (!r || adult === '1' || !(series || type === 'movie' || cartoon || wanted) || known.has(id) || !(Number(year) >= SINCE) || /Documentary/.test(genres)) continue;
  // A high rating from few people counts for less, as in the IMDb Top 250.
  const [middle, weight] = series ? [7.5, 60000] : [6.9, 50000];
  const score = (r.votes * r.rating + weight * middle) / (r.votes + weight);
  all.push({ id, en, studio: cartoon ? studioOf.get(id) : undefined, year: Number(year), series: series || undefined, rating: r.rating, votes: r.votes, score, runtime: Number(runtime) || undefined, genres: genres === '\\N' ? [] : genres.split(',') });
}
all.sort((a, b) => b.score - a.score);

const films = all.filter((x) => !x.series && x.votes >= 50000).slice(0, FILMS);
const chosen = new Set([...films, ...all.filter((x) => x.series && x.votes >= 30000).slice(0, SERIES), ...all.filter((x) => !x.series && cast[x.id] && x.rating >= 6.5 && x.votes >= 30000), ...all.filter((x) => x.studio), ...all.filter((x) => everything.has(x.id) && !x.genres.some((g) => /Talk-Show|News|Reality-TV|Game-Show/.test(g)))]);
const ids = [...chosen].map((x) => x.id);

const [ukTitles, ruTitles, origin] = [{}, {}, {}];
await pool(chunks(ids, 150), 3, async (part) => {
  const found = await fetchWikidata(part);
  Object.assign(ukTitles, found.ukTitles);
  Object.assign(origin, found.origin);
  for (const r of await sparql(`SELECT ?imdb ?ru WHERE { VALUES ?imdb { ${part.map((id) => `"${id}"`).join(' ')} } ?item wdt:P345 ?imdb; rdfs:label ?ru. FILTER(lang(?ru) = "ru") }`)) ruTitles[r.imdb] ??= r.ru;
});
const clean = (label) => label?.replace(/ \([^)]*(фільм|серіал|аніме|фильм|сериал|аниме)[^)]*\)$/, '');
const titles = [...chosen].filter((x) => !isRussian(origin[x.id])).map(({ votes, score, ...x }) => {
  const { countries = '', languages = '' } = origin[x.id] ?? {};
  const anime = x.genres.includes('Animation') && /JP/.test(countries) && (!languages || /\bja\b/.test(languages));
  return { ...x, uk: overrides[x.id]?.uk ?? clean(ukTitles[x.id]), ru: clean(ruTitles[x.id]), anime: anime || undefined, actors: cast[x.id] };
});
// The page shows how long a whole series takes.
const before = new Map((await readJson('top.json').catch(() => ({ titles: [] }))).titles.map((x) => [x.id, x]));
await pool(titles.filter((x) => x.series), 6, async (x) => {
  const m = await fetchMeta(x.id, true).catch(() => null);
  x.total = airedTotal(m?.seasons) ?? before.get(x.id)?.total;
  x.runtime ??= m?.runtime ?? before.get(x.id)?.runtime;
});
const pickedCast = Object.fromEntries(picked.filter((id) => cast[id]).map((id) => [id, cast[id]]));
await writeFile(path('top.json'), JSON.stringify({ actors: names.map(({ en, uk }) => ({ en, uk })), cast: pickedCast, studios: Object.fromEntries(picked.filter((id) => studioOf.has(id)).map((id) => [id, studioOf.get(id)])), titles }).replaceAll('{"id"', '\n{"id"') + '\n');
console.log(`${titles.length} titles: ${titles.filter((x) => !x.series).length} movies, ${titles.filter((x) => x.series).length} series, ${titles.filter((x) => x.anime).length} anime, ${titles.filter((x) => !x.uk).length} without a Ukrainian title, ${titles.filter((x) => !x.ru).length} without a Russian one`);
