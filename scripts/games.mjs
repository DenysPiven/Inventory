// Imports board games from the Telegram channel, their state from the Google Sheet and details from BoardGameGeek.
// With FULL=1 the details of all the games are refreshed, not only of the new ones.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fetchPost, fetchPosts } from './channel.mjs';
import { readSheet } from './sheet.mjs';

const FILE = new URL('../data/games.json', import.meta.url);
const PHOTOS = new URL('../data/photos/', import.meta.url);
const state = JSON.parse(await readFile(FILE, 'utf8'));
const { games } = state;
const kyivDay = (time) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(time));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// Cyrillic letters that look Latin are a common typo in the titles.
const LOOKALIKE = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', к: 'k', м: 'm', т: 't', н: 'h', в: 'b' };
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/[а-яі]/g, (c) => LOOKALIKE[c] ?? c);

const field = (text, name) => text.match(new RegExp(`^\\s*${name}[^\\s:]*:?\\s*(.+)$`, 'mi'))?.[1].trim();
const range = (s) => {
  const n = (s ?? '').match(/\d+/g)?.map(Number);
  return n && [n[0], n[1] ?? (/\+/.test(s) ? 99 : n[0])];
};

function parsePost(post) {
  const id = post.text.match(/boardgamegeek\.com\/boardgame(?:expansion)?\/(\d+)/)?.[1];
  const url = post.text.match(/https?:\/\/\S+/)?.[0];
  const name = post.text.split('\n').map((l) => l.trim()).find((l) => l && !/^https?:/.test(l));
  if (!id && !field(post.text, 'Жанр')) return null; // an announcement, not a game
  const game = { id: id ?? `post-${post.id}`, name, added: kyivDay(post.time), genre: field(post.text, 'Жанр') };
  if (!id) Object.assign(game, { url, players: range(field(post.text, 'Гр')), time: range(field(post.text, 'Час')) });
  return game;
}

async function api(kind, id) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://api.geekdo.com/api/${kind}?objectid=${id}&objecttype=thing`, { signal: AbortSignal.timeout(30000) }).catch(() => ({}));
    if (res.ok) return (await res.json()).item;
    if (attempt === 4) throw new Error(`BoardGameGeek ${id}: HTTP ${res.status ?? 'error'}`);
    await sleep(4000 * attempt);
  }
}

// Games that BoardGameGeek does not know keep the photo from their post.
async function savePhoto(game) {
  const post = await fetchPost(state.channel, Number(game.id.slice(5)));
  if (!post?.photo) return;
  const res = await fetch(post.photo, { signal: AbortSignal.timeout(30000) });
  if (!res.ok || !/^image\/jpeg/.test(res.headers.get('content-type'))) throw new Error(`No photo for ${game.name}: HTTP ${res.status}`);
  await mkdir(PHOTOS, { recursive: true });
  await writeFile(new URL(`${game.id}.jpg`, PHOTOS), Buffer.from(await res.arrayBuffer()));
  game.image = `../data/photos/${game.id}.jpg`;
}

async function refresh(game) {
  const [item, live] = [await api('geekitems', game.id), await api('dynamicinfo', game.id)];
  game.name ??= item.name;
  game.bgg = item.name;
  game.year = Number(item.yearpublished) || undefined;
  game.players = [Number(item.minplayers), Number(item.maxplayers)].map((n) => n || undefined);
  game.players = game.players[0] ? [game.players[0], game.players[1] ?? game.players[0]] : undefined;
  game.time = Number(item.maxplaytime) ? [Number(item.minplaytime) || Number(item.maxplaytime), Number(item.maxplaytime)] : undefined;
  game.image = item.images?.previewthumb;
  game.rating = Number(live.stats.average) ? Math.round(live.stats.average * 10) / 10 : undefined;
  game.weight = Number(live.stats.avgweight) ? Math.round(live.stats.avgweight * 10) / 10 : undefined;
  const ranks = live.rankinfo ?? [];
  game.rank = Number(ranks.find((r) => r.rankobjectid === 1)?.rank) || undefined;
  const best = live.polls?.userplayers?.best?.[0];
  game.best = best ? [best.min, best.max] : undefined;
}

const problems = [];
try {
  for (const post of await fetchPosts(state.channel, state.lastId)) {
    const game = parsePost(post);
    const known = game && games.find((g) => g.id === game.id);
    if (known) known.genre = game.genre ?? known.genre;
    else if (game) games.push(game);
    state.lastId = post.id;
  }
} catch (err) {
  problems.push(`Telegram import stopped: ${err.message}`);
}

let failed = 0;
for (const game of games) {
  if (!/^\d+$/.test(game.id)) {
    if (!game.image) await savePhoto(game).catch((err) => problems.push(err.message));
    continue;
  }
  if (game.bgg && !process.env.FULL) continue;
  try {
    await refresh(game);
  } catch (err) {
    problems.push(err.message);
    if (++failed === 5) break; // the site is down, the saved data stays
  }
  await sleep(150);
}

// The sheet is edited by hand: green means yes, red means no.
try {
  const sheet = await readSheet(state.sheet);
  const find = (title) => {
    const key = fold(state.aliases[title] ?? title);
    return games.find((g) => g.id === state.aliases[title]) ?? games.find((g) => fold(g.name) === key) ?? games.find((g) => g.bgg && fold(g.bgg) === key);
  };
  const green = (cell) => {
    const [r, g] = (cell?.color ?? '').match(/^FF(..)(..)/)?.slice(1).map((h) => parseInt(h, 16)) ?? [];
    return g > r;
  };
  // A price is a number in hryvnias, or a joke such as "priceless".
  const setPrice = (game, text = '') => {
    const price = text.match(/^\d+/)?.[0] ?? text;
    game.price = price === '' ? undefined : /^\d/.test(price) ? Number(price) : price;
  };
  // Columns are found by their titles, so they can be moved or removed.
  const columns = (rows) => Object.fromEntries(Object.entries(rows[0]).map(([letter, cell]) => [cell.text, letter]));
  const main = columns(sheet.Games);
  if (!main.Own || !main.Played) throw new Error('no Own or Played column');
  const wanted = columns(sheet.Wishlist);
  const listed = new Set();
  for (const row of sheet.Games.slice(1)) {
    const game = find(row.A.text);
    if (!game) {
      problems.push(`Not in the channel: ${row.A.text}`);
      continue;
    }
    listed.add(game);
    game.own = green(row[main.Own]) || undefined;
    game.played = green(row[main.Played]) || undefined;
    setPrice(game, row[main['Ціна (грн)']]?.text);
  }
  for (const game of games) {
    if (!listed.has(game) && !game.wishOnly) game.played = true; // newer posts are written after a game
    delete game.wish;
  }
  for (const row of sheet.Wishlist.slice(1)) {
    const game = find(row.A.text);
    if (!game) continue;
    game.wish = Number(row[wanted.Rating]?.text) || 1;
    if (game.price === undefined) setPrice(game, row[wanted['Ціна (грн)']]?.text);
  }
  state.top = sheet['My Top 10'].slice(1).map((row) => find(row.B.text)?.id).filter(Boolean);
} catch (err) {
  problems.push(`The sheet was skipped: ${err.message}`);
}

if (!failed) state.updated = kyivDay(Date.now());
await writeFile(FILE, JSON.stringify(state, null, 1) + '\n');
for (const p of problems) console.log(`::warning::${p}`);
console.log(`${games.length} games, ${games.filter((g) => g.own).length} owned, ${games.filter((g) => g.played).length} played, ${failed} not refreshed`);
