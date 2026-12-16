// Parses posts about films and finds the titles on IMDb.
import { suggest, wikidataIds } from './sources.mjs';

const SEASON = /сезон|season/i;
const EPISODE = /сер[іи]|епізод|эпизод|episode/i;

// "Рік та Морті (7 сезон 1-10 серії)" -> { title, seasons: 'S7E1-10' }
export function parseLine(raw) {
  const line = raw.replace(/\s+/g, ' ').trim();
  const mark = line.match(/^([+\-–—•*])\s+/)?.[1];
  let title = line.replace(/^[+\-–—•*]\s+/, '');
  if (!title || title.startsWith('#') || /^https?:/.test(title)) return null;
  const out = { mark };
  // A heart or a star in the text marks a favourite. Channel reactions are not used: they do not show who left them.
  if (/[❤♥⭐]/u.test(title)) {
    out.favourite = true;
    title = title.replace(/[❤♥⭐]\uFE0F?/gu, ' ').trim();
  }
  const rating = title.match(/\(?\b(10|\d)\s*\/\s*10\)?/);
  if (rating) {
    out.rating = Number(rating[1]);
    title = title.replace(rating[0], ' ');
  }
  title = title.replace(/\(([^()]*)\)/g, (all, inner) => {
    const year = inner.match(/\b(19\d\d|20\d\d)\b/);
    if (SEASON.test(inner) || EPISODE.test(inner)) {
      // "1-2 сезони, 3 сезон 1-12 серія" -> S1-2,3E1-12
      const parts = [...inner.matchAll(/(\d+(?:\s*[-–,]\s*\d+)*)\s*(?:fan\s+)?(?:сезон|season)[а-яіїa-z]*(?:\s+(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:сер|епізод|эпизод|episode))?/gi)]
        .map(([, n, from, to]) => {
          const list = n.replace(/\s/g, '').replace(/–/g, '-');
          return from && /^\d+$/.test(list) ? `${list}E${to ? `${Math.max(1, from)}-${to}` : `1-${from}`}` : list;
        });
      const e = inner.match(/(\d+)(?:\s*[-–]\s*(\d+))?\s*(?:сер|епізод|эпизод|episode)/i);
      if (parts.length) out.seasons = `S${parts.join(',')}`;
      else if (e) out.seasons = e[2] ? `S1E${Math.max(1, e[1])}-${e[2]}` : `E1-${e[1]}`;
      return ' ';
    }
    if (year) {
      out.year = Number(year[1]);
      return ' ';
    }
    return /фільм|фильм|film|movie/i.test(inner) ? ' ' : all;
  });
  // A year after a dash: "Толкін — 2019".
  const tail = title.match(/\s[-–—]\s*(19\d\d|20\d\d)\s*$/);
  if (tail) {
    out.year = Number(tail[1]);
    title = title.slice(0, tail.index);
  }
  out.title = title.replace(/\s[-–—]\s*$/, '').replace(/\s+/g, ' ').trim();
  return out.title ? out : null;
}

const SERIES = ['tvSeries', 'tvMiniSeries'];
const FILMS = ['movie', 'tvMovie', 'video', 'tvSpecial', 'short', 'tvShort'];
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const toHit = (h, sure) => ({ id: h.id, name: h.l, year: h.y, series: SERIES.includes(h.qid), sure });

// Titles are looked up in the library, then by exact Wikidata label, then in IMDb search.
// Only an exact title counts as sure; everything else is marked for review.
export async function findTitle(item, library = []) {
  const wanted = fold(item.title);
  const kinds = item.seasons ? SERIES : item.year ? FILMS : [...FILMS, ...SERIES];
  const fits = (h) => kinds.includes(h.qid) && h.y && (!item.year || Math.abs(h.y - item.year) <= 1);

  const own = library.filter((t) => [t.en, t.uk].some((n) => n && fold(n) === wanted)
    && (item.seasons ? t.series : true) && (!item.year || (!t.series && Math.abs(t.year - item.year) <= 1)));
  if (own.length === 1) return { id: own[0].id, name: own[0].en, year: own[0].year, series: Boolean(own[0].series), sure: true };

  const labelled = [];
  for (const id of await wikidataIds(item.title, (text) => fold(text) === wanted)) {
    const hit = (await suggest(id)).find((h) => h.id === id);
    if (hit && fits(hit)) labelled.push(hit);
  }
  if (labelled.length) return toHit(labelled[0], labelled.length === 1);

  const queries = [item.year && `${item.title} ${item.year}`, item.title, item.title.split(/[:.]/)[0]].filter(Boolean);
  for (const q of new Set(queries)) {
    const hits = (await suggest(q)).filter(fits);
    const exact = hits.filter((h) => fold(h.l) === wanted);
    if (exact.length) return toHit(exact[0], exact.length === 1 || Boolean(item.year));
    if (hits.length) return toHit(hits[0], false);
  }
  return null;
}
