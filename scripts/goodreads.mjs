// Book search and details from Goodreads. No API key is needed.

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Under load Goodreads answers with a stub page, so the caller says what a real answer looks like.
async function get(url, isReal) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      if (res.ok && isReal(text)) return text;
      throw new Error(`HTTP ${res.status}, ${text.length} bytes`);
    } catch (err) {
      if (attempt === 4) throw new Error(`${url}: ${err.message}`);
      await sleep(6000 * attempt);
    }
  }
}

const search = async (q) => JSON.parse(await get(`https://www.goodreads.com/book/auto_complete?format=json&q=${encodeURIComponent(q)}`, (text) => text.startsWith('[')));

const toHit = (h, sure) => ({
  id: h.bookId, sure, title: h.bookTitleBare, author: h.author?.name, pages: h.numPages || undefined, rating: Number(h.avgRating) || undefined,
  cover: /nophoto/.test(h.imageUrl) ? undefined : h.imageUrl.replace(/\._S[XY]\d+_/, ''),
});

// Returns { id, sure, ... }. Only an exact title of a book that people have rated counts as sure.
export async function findBook(item) {
  const wanted = [item.full, item.title].map(fold);
  let first;
  for (const q of new Set([item.by && `${item.title} ${item.by}`, item.full, item.title].filter(Boolean))) {
    const hits = (await search(q)).filter((h) => h.ratingsCount > 0);
    const exact = hits.filter((h) => wanted.includes(fold(h.bookTitleBare)));
    if (exact.length) return toHit(exact[0], exact[0].ratingsCount >= 20);
    first ??= hits[0];
  }
  return first ? toHit(first, false) : null;
}

const IGNORED = new Set(['Fiction', 'Audiobook', 'Adult', 'School', 'Literature', 'Unfinished', 'Book Club', 'Read For School', 'Novels', 'Comix', 'Comic Book', 'Graphic Novels Comics', 'Adult Fiction', 'Books About Books', 'Comics', 'Graphic Novels', 'Manga', 'Media Tie In']);

export async function fetchBook(id) {
  const html = await get(`https://www.goodreads.com/book/show/${id}`, (text) => text.includes('__NEXT_DATA__'));
  const json = html.match(/__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  const state = json && JSON.parse(json).props.pageProps.apolloState;
  const book = state && Object.values(state).find((v) => v.__typename === 'Book' && String(v.legacyId) === String(id) && v.title);
  if (!book) throw new Error(`Goodreads book ${id} cannot be read`);
  const work = state[book.work?.__ref] ?? {};
  const author = state[book.primaryContributorEdge?.node?.__ref];
  const genres = (book.bookGenres ?? []).map((g) => g.genre.name);
  const time = work.details?.publicationTime;
  return {
    title: book.title.replace(/\s+/g, ' ').trim(),
    author: author?.name?.replace(/\s+/g, ' '),
    main: state[work.bestBook?.__ref]?.legacyId,
    year: time ? new Date(time).getUTCFullYear() : undefined,
    pages: book.details?.numPages || undefined,
    rating: work.stats?.averageRating || undefined,
    cover: book.imageUrl && !/nophoto/.test(book.imageUrl) ? book.imageUrl : undefined,
    kind: genres.slice(0, 5).some((g) => /comic|graphic novel|manga/i.test(g)) ? 'comic' : 'book',
    genres: genres.filter((g) => !IGNORED.has(g)).slice(0, 4),
  };
}
