// Reads a public Telegram channel through its web preview (t.me/s/<channel>) and parses posts about films.
import { suggest, wikidataIds } from './sources.mjs';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) =>
  e[0] !== '#' ? ENTITIES[e] ?? all : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));

export function parsePage(html) {
  return html.split('<div class="tgme_widget_message_wrap').slice(1).map((block) => {
    const id = Number(block.match(/data-post="[^"/]+\/(\d+)"/)?.[1]);
    const time = block.match(/<time datetime="([^"]+)" class="time"/)?.[1] ?? block.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
    const body = block.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const text = decode(body.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim();
    const reactions = [...block.matchAll(/<span class="tgme_reaction[^"]*">[\s\S]*?<b>([^<]+)<\/b>/g)].map((m) => m[1]);
    return { id, time, text, reactions };
  }).filter((m) => m.id && m.time);
}

// Posts newer than lastId, oldest first.
export async function fetchPosts(channel, lastId = 0) {
  const posts = new Map();
  for (let before = '', page = 0; page < 200; page++) {
    const res = await fetch(`https://t.me/s/${channel}${before && `?before=${before}`}`, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
    if (res.status !== 200) throw new Error(`The channel "${channel}" has no public preview (HTTP ${res.status})`);
    const found = parsePage(await res.text());
    if (!found.length) break;
    for (const p of found) posts.set(p.id, p);
    const oldest = Math.min(...found.map((p) => p.id));
    if (oldest <= lastId + 1 || oldest === before) break;
    before = oldest;
  }
  return [...posts.values()].filter((p) => p.id > lastId).sort((a, b) => a.id - b.id);
}

const SEASON = /сезон|season/i;
const EPISODE = /сер[іи]|епізод|эпизод|episode/i;

// "Рік та Морті (7 сезон 1-10 серії)" -> { title, seasons: 'S7E1-10' }
export function parseLine(raw) {
  const line = raw.replace(/\s+/g, ' ').trim();
  const mark = line.match(/^([+\-–—•*])\s+/)?.[1];
  let title = line.replace(/^[+\-–—•*]\s+/, '');
  if (!title || title.startsWith('#') || /^https?:/.test(title)) return null;
  const out = { mark };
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
