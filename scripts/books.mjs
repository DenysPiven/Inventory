// Imports new posts of the Telegram channel into data/books.json and takes their details from Goodreads.
// With FULL=1 the details of all the books are refreshed, not only of the new ones.
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { fetchPosts, fetchPost } from './channel.mjs';
import { findBook, fetchBook } from './goodreads.mjs';

const FILE = new URL('../data/books.json', import.meta.url);
const state = JSON.parse(await readFile(FILE, 'utf8'));
const { books } = state;
const kyivDay = (time) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(time));
const today = kyivDay(Date.now());
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const hasCyrillic = (s) => /\p{Script=Cyrillic}/u.test(s);
// "+ Title - Author (1993)" -> { mark: '+', title, by, year }
function parseLine(raw) {
  let line = raw.replace(/\s+/g, ' ').trim();
  const mark = line.match(/^([+\-–—*])\s+/)?.[1];
  line = line.replace(/^[+\-–—•*]\s+/, '');
  if (!line || line.startsWith('#') || /^https?:/.test(line)) return null;
  const out = { mark: mark && (mark === '+' || mark === '*' ? '+' : '-') };
  // A heart or a star in the text marks a favourite. Channel reactions are not used: they do not show who left them.
  if (/[❤♥⭐]/u.test(line)) {
    out.favourite = true;
    line = line.replace(/[❤♥⭐]\uFE0F?/gu, ' ').trim();
  }
  line = line.replace(/\(?\b(10|\d)\s*\/\s*10\)?/, (all, n) => { out.myRating = Number(n); return ' '; })
    .replace(/\((1\d{3}|20\d\d)\)/, (all, y) => { out.year = Number(y); return ' '; })
    .replace(/\s+/g, ' ').trim();
  const cut = Math.max(...[' - ', ' – ', ' — '].map((dash) => line.lastIndexOf(dash)));
  out.full = line;
  out.title = cut > 0 ? line.slice(0, cut).trim() : line;
  if (cut > 0) out.by = line.slice(cut + 3).trim();
  return out.title ? out : null;
}

// A post is either a checklist with a header ("Series - Author", then + and - lines)
// or books, one per line, optionally followed by an empty line and a note.
function parsePost(text) {
  const lines = text.split('\n').map(parseLine);
  if (lines.filter((l) => l?.mark).length > 1) {
    const header = lines.find((l) => l && !l.mark);
    return { checklist: true, items: lines.filter((l) => l?.mark).map((l) => ({ ...l, by: l.by ?? header?.by })) };
  }
  const [books, ...rest] = text.split(/\n\s*\n/);
  return { items: books.split('\n').map(parseLine).filter(Boolean), note: rest.join('\n').trim() };
}

const review = [];
let added = 0;

async function create(item, post) {
  const hit = await findBook(item);
  const book = { id: hit?.id ?? `post-${post.id}-${added}`, uk: item.title, en: item.title, by: item.by, byUk: item.by, year: item.year };
  if (hit) {
    // Without the book page the search result is enough; the rest is filled in on a later run.
    const own = await fetchBook(hit.id).catch(() => hit);
    const main = own.main && String(own.main) !== hit.id ? await fetchBook(own.main).catch(() => own) : own;
    Object.assign(book, { en: main.title.replace(/\s*\([^)]*#[^)]*\)$/, ''), by: main.author ?? item.by, byUk: item.by ?? own.author, year: item.year ?? own.year, kind: own.kind, pages: own.pages, rating: own.rating, cover: own.cover });
    if (!hasCyrillic(item.title)) book.uk = hasCyrillic(own.title) ? own.title : item.title;
    if (!hit.sure) {
      book.unsure = true;
      review.push(`- Please check: **${item.full}** was matched to [${own.title}](https://www.goodreads.com/book/show/${hit.id}) (post ${post.id})`);
    }
  } else review.push(`- Not found, added without details: **${item.full}** (post ${post.id})`);
  if (item.favourite) book.favourite = true;
  if (item.myRating !== undefined) book.myRating = item.myRating;
  return book;
}

async function importPosts() {
  // In a checklist a book on the plan ("-") can turn into a finished one ("+") later.
  for (const [id, titles] of Object.entries(state.open)) {
    const post = await fetchPost(state.channel, Number(id));
    const done = post ? parsePost(post.text).items.filter((i) => i.mark === '+').map((i) => fold(i.title)) : [];
    for (const title of titles.filter((name) => done.includes(fold(name)))) {
      const book = books.find((b) => b.planned && fold(b.uk) === fold(title));
      if (!book) continue;
      delete book.planned;
      books.push(...books.splice(books.indexOf(book), 1));
      book.date = today;
      added++;
    }
    state.open[id] = titles.filter((name) => !done.includes(fold(name)));
    if (!state.open[id].length) delete state.open[id];
  }

  for (const post of await fetchPosts(state.channel, state.lastId)) {
    const { items, note, checklist } = parsePost(post.text);
    const fresh = [];
    for (const item of items) {
      const book = await create(item, post);
      added++;
      const known = books.find((b) => b.id === book.id);
      const day = kyivDay(post.time);
      if (known && item.mark !== '-' && !known.planned) {
        known.again = [...(known.again ?? []), day];
        continue;
      }
      if (known && item.mark === '-') continue;
      if (known) books.splice(books.indexOf(known), 1);
      if (item.mark === '-') book.planned = true;
      else book.date = checklist ? day.slice(0, 4) : day; // the exact days inside a checklist are unknown
      if (note && items.length === 1) book.note = { en: note, uk: note };
      fresh.push(book);
    }
    books.push(...fresh);
    const plans = items.filter((i) => checklist && i.mark === '-').map((i) => i.title);
    if (plans.length) state.open[post.id] = plans;
    state.lastId = post.id;
  }
}

try {
  if (state.channel) await importPosts();
} catch (err) {
  // The rest is retried on the next run.
  console.log(`::warning::Telegram import stopped: ${err.message}`);
}

// "fixed" lists the fields set by hand.
let failed = 0;
let inRow = 0;
for (const book of books) {
  if (!/^\d+$/.test(book.id) || (book.genres && !process.env.FULL)) continue;
  try {
    const info = await fetchBook(book.id);
    for (const key of ['year', 'pages', 'rating', 'cover', 'kind', 'genres']) {
      if (book.fixed?.includes(key) || (key === 'year' && book.year) || (key === 'kind' && book.kind)) continue;
      if (key === 'cover' && book.cover?.startsWith('../')) continue; // chosen by hand
      if (info[key] !== undefined) book[key] = info[key];
    }
    inRow = 0;
  } catch (err) {
    failed++;
    inRow++;
    console.log(`::warning::${err.message}`);
    if (inRow === 3) break; // Goodreads is down, the saved data stays
  }
  await new Promise((done) => setTimeout(done, 1500));
}

if (!failed) state.updated = today;
await writeFile(FILE, JSON.stringify(state, null, 1) + '\n');
if (review.length && process.env.REVIEW_FILE) await appendFile(process.env.REVIEW_FILE, review.join('\n') + '\n');
console.log(`${books.length} books, ${added} added, ${review.length} to check, ${failed} not refreshed`);
