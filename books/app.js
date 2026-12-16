import { $, LOCALES, esc, fold, load, num, on, one, plural, renderSections, rows, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Книжки', search: 'Назва або автор', year: 'За роками', author: 'За авторами', kind: 'За типом', none: 'Нічого не знайдено.',
    plan: 'Ще прочитаю', many: 'Інші автори', read: 'Прочитано', again: 'Перечитано', books: 'Книжки', comics: 'Комікси', close: 'Закрити', link: 'Відкрити на Goodreads', unsure: 'Назва була неоднозначна, тож це може бути інша книжка.',
    favourite: 'Улюблене', myRating: 'Моя оцінка', published: 'перше видання', bc: 'до н. е.', figures: 'У цифрах', stack: (m) => `Якщо скласти все в одну стопку, вийде приблизно ${m} м.`,
    authors: 'Автори за сторінками', longest: 'Найдовші книжки', best: 'Найвищий рейтинг Goodreads', oldest: 'Найдавніші', average: 'Середній Goodreads', people: 'Автори',
    spines: 'Корінці', inComics: 'Сторінок у коміксах', hint: 'Товщина корінця відповідає кількості сторінок, комікси тонші, бо читаються швидше.', updated: 'Рейтинги оновлено', data: 'Обкладинки, сторінки й рейтинги: Goodreads.', failed: 'Полиця не завантажилася. Онови сторінку.',
    book: { one: 'книжка', few: 'книжки', many: 'книжок', other: 'книжки' }, comic: { one: 'комікс', few: 'комікси', many: 'коміксів', other: 'коміксу' }, page: { one: 'сторінка', few: 'сторінки', many: 'сторінок', other: 'сторінки' },
  },
  en: {
    brand: 'Books', search: 'Title or author', year: 'By year', author: 'By author', kind: 'By type', none: 'Nothing found.',
    plan: 'Still to read', many: 'Other authors', read: 'Read', again: 'Read again', books: 'Books', comics: 'Comics', close: 'Close', link: 'Open on Goodreads', unsure: 'The title was ambiguous, so this may be a different book.',
    favourite: 'Favourite', myRating: 'My rating', published: 'first published', bc: 'BC', figures: 'In numbers', stack: (m) => `Stacked up, they would stand about ${m} m tall.`,
    authors: 'Authors by pages', longest: 'Longest books', best: 'Highest on Goodreads', oldest: 'Oldest', average: 'Average Goodreads', people: 'Authors',
    spines: 'Spines', inComics: 'Pages of comics', hint: 'The thickness of a spine follows the number of pages. Comics are thinner because they read faster.', updated: 'Ratings updated', data: 'Covers, pages and ratings: Goodreads.', failed: 'The shelf did not load. Reload the page.',
    book: { one: 'book', other: 'books' }, comic: { one: 'comic', other: 'comics' }, page: { one: 'page', other: 'pages' },
  },
};
// Cloth colours of the spines with a readable text colour each.
const CLOTH = [['#a8322f', '#fff3e0'], ['#e0b04a', '#2a1c05'], ['#2f7f79', '#ffffff'], ['#e9dfc7', '#33261a'], ['#6d4a86', '#ffffff'], ['#c9612f', '#1d0c04'], ['#5b7a3a', '#ffffff'], ['#8fb4d6', '#10233c'], ['#3d4f66', '#ffffff']];
// Books of one author share a colour by default. A series keeps one colour whoever wrote it.
const SERIES = [
  [/^Harry Potter/, ['#a8322f', '#fff3e0']], [/^Avatar|^Katara/, ['#8fb4d6', '#10233c']], [/^Rick and Morty/, ['#5b7a3a', '#ffffff']],
  [/^Hellboy/, ['#c9612f', '#1d0c04']], [/^Scott Pilgrim/, ['#e0b04a', '#2a1c05']], [/^Watchmen|^Rorschach/, ['#2f7f79', '#ffffff']], [/^1984/, ['#e9dfc7', '#33261a']],
];

// Words for the search that are missing from the titles.
const ALSO = [
  [(b) => b.by === 'Andrzej Sapkowski', 'Відьмак The Witcher'], [(b) => /^Katara/.test(b.en), 'Аватар Avatar'], [(b) => /^Rorschach/.test(b.en), 'Вартові Watchmen'],
];
const words = (b) => fold([b.uk, b.en, b.by, b.byUk, ...ALSO.filter(([test]) => test(b)).map(([, also]) => also)].join(' '));

const state = { lang: savedLang(), group: 'year', q: '', spines: false };
let data;
const t = () => STRINGS[state.lang];
const n = (value) => num(value, state.lang);
const count = (value, unit) => plural(value, t()[unit], state.lang);
const title = (b) => b[state.lang];
const author = (b) => (state.lang === 'uk' ? b.byUk : b.by) ?? b.by ?? '';
const done = () => data.books.filter((b) => !b.planned);
const isBook = (b) => b.kind !== 'comic';
const pages = (list) => list.reduce((sum, b) => sum + (b.pages ?? 0), 0);
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
const published = (y) => (y < 0 ? `${-y} ${t().bc}` : y);
const cover = (b, width) => (b.cover?.startsWith('http') ? b.cover.replace(/\.jpg$/, `._SX${width}_.jpg`) : b.cover);
const counts = (list) => {
  const comics = list.filter((b) => b.kind === 'comic').length;
  return [list.length - comics && count(list.length - comics, 'book'), comics && count(comics, 'comic')].filter(Boolean).join(', ');
};
const date = (d) => (d.length === 4 ? d : new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`)).replace(/ р\.$/, ''));

function book(b) {
  const label = `${title(b)}, ${author(b)}`;
  const attrs = `href="#${esc(b.id)}" data-id="${esc(b.id)}" aria-label="${esc(label)}" title="${esc(label)}"`;
  const img = b.cover ? `<img src="${esc(cover(b, 318))}" alt="" loading="lazy">` : '';
  if (img && !state.spines) return `<a class="book" ${attrs}>${img}</a>`;
  const [c, ink] = SERIES.find(([name]) => name.test(b.en))?.[1] ?? CLOTH[hash(b.by ?? b.en) % CLOTH.length];
  const w = Math.round(Math.min(130, 40 + Math.max(0, (b.pages ?? 150) / (isBook(b) ? 1 : 4) - 100) / 22));
  const h = b.kind === 'comic' ? 100 - (hash(b.id) % 4) : 88 + (hash(b.id) % 9);
  return `<a class="book${b.planned ? ' plan' : ''}" ${attrs}><span class="spine" style="--w:${w}px;--h:${h}%;--c:${c};--t:${ink}${title(b).length > 30 ? ';font-size:15px' : ''}"><span>${esc(title(b))}</span></span>${img}</a>`;
}

function shelves() {
  const s = t();
  const list = [...done()].reverse();
  const groups = new Map();
  const put = (key, b) => groups.set(key, [...(groups.get(key) ?? []), b]);
  if (state.group === 'year') for (const b of list) put(b.date.slice(0, 4), b);
  if (state.group === 'kind') for (const b of list) put(b.kind === 'comic' ? s.comics : s.books, b);
  if (state.group === 'author') {
    for (const b of [...list].reverse()) put(author(b), b);
    const single = [...groups].filter(([, items]) => items.length === 1).flatMap(([key, items]) => (groups.delete(key), items));
    const sorted = [...groups].sort((a, b) => b[1].length - a[1].length);
    groups.clear();
    for (const [key, items] of sorted) groups.set(key, items);
    if (single.length) groups.set(s.many, single);
  }
  const out = [...groups].sort((a, b) => (state.group === 'year' ? b[0] - a[0] : 0)).map(([key, items]) => [key, `${counts(items)}, ${count(pages(items.some(isBook) ? items.filter(isBook) : items), 'page')}`, items]);
  const plans = data.books.filter((b) => b.planned);
  if (plans.length) out.splice(state.group === 'year' ? 1 : out.length, 0, [s.plan, counts(plans), plans]);
  return out.map(([key, info, items]) => `<section class="case"><h2>${esc(key)} <small>${info}</small></h2>
    <div class="shelf ${state.spines ? 'spines' : 'covers'}">${items.map(book).join('')}</div></section>`).join('');
}

function search() {
  const q = fold(state.q);
  let found = 0;
  for (const el of document.querySelectorAll('.book')) {
    const b = data.books.find((x) => x.id === el.dataset.id);
    const hit = !q || words(b).includes(q);
    el.classList.toggle('dim', !hit);
    found += hit;
  }
  for (const el of document.querySelectorAll('.case')) el.hidden = !el.querySelector('.book:not(.dim)');
  $('#none').hidden = found > 0;
}

function figures() {
  const s = t();
  const list = done();
  const rated = list.filter((b) => b.rating);
  const by = new Map();
  for (const b of list.filter(isBook)) by.set(author(b), (by.get(author(b)) ?? 0) + (b.pages ?? 0));
  const top = (items, value, text) => [...items].sort((a, b) => value(b) - value(a)).slice(0, 7).map((b) => [title(b), value(b), text(b), `#${b.id}`]);
  const oldest = list.filter((b) => b.year).sort((a, b) => a.year - b.year).slice(0, 7);
  const comics = list.filter((b) => b.kind === 'comic').length;
  const facts = [[n(list.length - comics), s.books], [n(comics), s.comics], [n(new Set(list.map(author)).size), s.people], [n(pages(list.filter((b) => !isBook(b)))), s.inComics], [one(rated.reduce((a, b) => a + b.rating, 0) / rated.length, state.lang), s.average]];
  const block = (head, html) => `<section><h2>${head}</h2>${html}</section>`;
  return `<section class="figures"><h2>${s.figures}</h2><p class="huge">${count(pages(list.filter(isBook)), 'page')}</p>
    <p class="hint">${s.stack(one(pages(list) / 2 * 0.0001 + list.length * 0.002, state.lang))}</p>
    <dl class="facts">${facts.map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></section>
    <div class="columns" style="margin-top:44px">
      ${block(s.authors, rows([...by].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([name, p]) => [name, p, n(p)])))}
      ${block(s.longest, rows(top(list.filter((b) => b.pages && isBook(b)), (b) => b.pages, (b) => n(b.pages))))}
      ${block(s.best, rows(top(rated, (b) => b.rating, (b) => new Intl.NumberFormat(LOCALES[state.lang], { minimumFractionDigits: 2 }).format(b.rating))))}
      ${block(s.oldest, rows(oldest.map((b) => [title(b), 2030 - b.year, published(b.year), `#${b.id}`])))}
    </div>`;
}

function card(b) {
  const s = t();
  const other = b[state.lang === 'uk' ? 'en' : 'uk'];
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${b.cover ? `<img src="${esc(cover(b, 475))}" alt="">` : ''}
    <div class="head"><h2>${esc(title(b))}</h2>
      ${other !== title(b) ? `<p class="other">${esc(other)}</p>` : ''}
      <p class="other">${esc(author(b))}</p>
      <p class="other">${[b.year && `${published(b.year)} (${s.published})`, b.pages && count(b.pages, 'page')].filter(Boolean).join(', ')}</p>
      <p class="scores">${b.rating ? `<b class="imdb" aria-label="Goodreads ${b.rating}">★ ${new Intl.NumberFormat(LOCALES[state.lang]).format(b.rating)}</b>` : ''}${b.myRating !== undefined ? `<span>${s.myRating}: ${b.myRating}/10</span>` : ''}${b.favourite ? `<span>♥ ${s.favourite}</span>` : ''}</p></div>
    <div class="info">
      <h3>${b.planned ? s.plan : s.read}</h3>
      <ul>${b.planned ? '' : `<li><b>${date(b.date)}</b>${b.note ? `<q>${esc(b.note[state.lang])}</q>` : ''}</li>`}${(b.again ?? []).map((d) => `<li><b>${date(d)}</b> ${s.again}</li>`).join('')}</ul>
      ${b.unsure ? `<p class="hint">${s.unsure}</p>` : ''}
      ${/^\d+$/.test(b.id) ? `<a class="button solid" href="https://www.goodreads.com/book/show/${b.id}" target="_blank" rel="noopener">${s.link}</a>` : ''}
    </div>`;
}

function render() {
  const s = t();
  renderSections('books', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  $('#tagline').textContent = `${counts(done())}, ${count(pages(done().filter(isBook)), 'page')}`;
  $('#main').innerHTML = `<form class="filters" id="filters"><input type="search" name="q" value="${esc(state.q)}" placeholder="${s.search}" aria-label="${s.search}" autocomplete="off" enterkeyhint="search">
      <div class="group" role="group">${['year', 'author', 'kind'].map((g) => `<button type="button" data-group="${g}" aria-pressed="${state.group === g}">${s[g]}</button>`).join('')}</div></form>
    <div class="total"><span id="hint">${state.spines ? s.hint : ''}</span><button type="button" class="check" data-spines aria-pressed="${state.spines}">${s.spines}</button></div><p class="empty" id="none" hidden>${s.none}</p>
    <div id="shelves">${shelves()}</div>${figures()}`;
  search();
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.data}</p>${moreProjects(state.lang)}`;
}

export async function start() {
  state.lang = savedLang();
  on('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.lang) {
      state.lang = b.dataset.lang;
      saveLang(state.lang);
      render();
    } else if (b && 'spines' in b.dataset) {
      state.spines = !state.spines;
      b.setAttribute('aria-pressed', state.spines);
      $('#hint').textContent = state.spines ? t().hint : '';
      $('#shelves').innerHTML = shelves();
      search();
    } else if (b?.dataset.group) {
      state.group = b.dataset.group;
      for (const el of document.querySelectorAll('[data-group]')) el.setAttribute('aria-pressed', el === b);
      $('#shelves').innerHTML = shelves();
      search();
    }
  });
  // Keeps the cover that opens over a spine inside the shelf.
  on('mouseover', (e) => {
    const el = e.target.closest('.spines .book');
    const img = el?.querySelector('img');
    if (!img) return;
    const spine = el.getBoundingClientRect();
    const shelf = el.parentElement.getBoundingClientRect();
    const left = spine.left + spine.width / 2 - 75;
    img.style.left = `${Math.max(shelf.left, Math.min(left, shelf.right - 150)) - spine.left}px`;
  });
  on('input', (e) => {
    if (e.target.name !== 'q') return;
    state.q = e.target.value;
    search();
  });
  on('submit', (e) => {
    if (e.target.id !== 'filters') return;
    e.preventDefault();
    document.activeElement.blur();
  });

  try {
    data = await load('books');
    render();
    setupCard((id) => data.books.find((b) => b.id === id), card);
  } catch (err) {
    console.error(err);
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
  }
}
