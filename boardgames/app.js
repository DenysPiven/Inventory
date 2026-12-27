import { $, LOCALES, esc, fold, load, num, on, one, plural, renderSections, rows, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

// Genres are written by hand in the channel posts, in Ukrainian.
const GENRES = {
  Стратегії: 'Strategy', Стратегія: 'Strategy', 'Для компанії': 'Party', Логічні: 'Logic', Логічна: 'Logic', Логіка: 'Logic', Економіка: 'Economic',
  Економічна: 'Economic', 'Економічна стратегія': 'Economic strategy', Торг: 'Trading', Карткова: 'Cards', Карточна: 'Cards',
  Кооператив: 'Cooperative', Детектив: 'Detective', Командна: 'Team', Рольова: 'Role-playing', Дедукція: 'Deduction', Ставки: 'Betting',
  Творча: 'Creative', Фізична: 'Physical', Швидкість: 'Speed', Увага: 'Attention', Перегони: 'Race', Фентезі: 'Fantasy', Імпостер: 'Impostor',
  Лабіринт: 'Maze', Синхронізація: 'Synchronisation', Асоціації: 'Associations', Шаради: 'Charades', Крокодил: 'Charades', Виживання: 'Survival',
  Монополія: 'Monopoly', Малювання: 'Drawing', Малування: 'Drawing', Креслення: 'Map drawing', ККГ: 'Collectible cards', Пригоди: 'Adventure',
  Пригода: 'Adventure', Азарт: 'Gambling', Мафія: 'Mafia', 'Для дідів': 'For grandpas', Сімейна: 'Family', Вдача: 'Luck', Удача: 'Luck',
  Кубики: 'Dice', Аукціон: 'Auction', Колодобудівна: 'Deck building', Вікторина: 'Quiz', Взятки: 'Trick-taking', Спритність: 'Dexterity',
  Дитяча: 'Kids', Шахи: 'Chess', Пасьянс: 'Solitaire', Блеф: 'Bluffing', Дженга: 'Jenga', Дуель: 'Duel',
  'Кооперативний горор-бойовик': 'Cooperative horror', Соло: 'Solo', Амерітреш: 'Ameritrash', Трилер: 'Thriller',
};
const STRINGS = {
  uk: {
    brand: 'Настілки', played: 'Грав', own: 'Маю', shows: { all: 'Усі', played: 'Грав', unplayed: 'Не грав', own: 'Маю', notOwn: 'Не маю' }, search: 'Назва гри', sort: 'Порядок', budget: 'Ціна до', any: 'Будь-яка',
    sorts: { rating: 'Рейтинг BGG', new: 'Спершу нові', price: 'Спершу дорогі', cheap: 'Спершу дешеві', hard: 'Спершу складні', title: 'За назвою' },
    none: 'Такої гри в списку немає.', folk: 'Не зовсім настілки', folkHint: 'Народні й класичні ігри.', top: 'Мій топ 10', figures: 'У цифрах', min: 'хв', bestFor: 'найкраще',
    weight: 'Складність', of5: 'з 5', rank: 'Місце на BGG', year: 'Рік', added: 'У списку з', price: 'Ціна', genre: 'Жанр', time: 'Тривалість', players: 'Гравців', free: 'безкоштовно', bc: 'до н. е.',
    isOwn: 'є в мене', isPlayed: 'грав', notPlayed: 'ще не грав', wished: 'у вішлісті', boxes: (n) => `Мої коробки: ${n}`, noBoxes: (n) => `Чого ще немає: ${n}`, custom: 'кастом', soon: (y) => `вийде у ${y}`, ownBadge: 'маю', close: 'Закрити', link: 'Відкрити на BoardGameGeek', other: 'Докладніше про гру', collection: 'Моя колекція на BGG',
    worth: 'Коштує моя колекція', wishWorth: 'Коштує вішліст', hundred: 'Зіграно з топ-100 BGG', average: 'Середній рейтинг BGG', dear: 'Найдорожчі в колекції', heavy: 'Найскладніші, у які грав', best: 'Найвищий рейтинг BGG', old: 'Найдавніші',
    updated: 'Оновлено', data: 'Рейтинги й коробки: BoardGameGeek. Ціни приблизні, з моєї таблиці.', failed: 'Список не завантажився. Онови сторінку.',
    game: { one: 'гра', few: 'гри', many: 'ігор', other: 'гри' },
  },
  en: {
    brand: 'Board games', played: 'Played', own: 'Owned', shows: { all: 'All', played: 'Played', unplayed: 'Not played', own: 'Owned', notOwn: 'Not owned' }, search: 'Game title', sort: 'Order', budget: 'Price up to', any: 'Any',
    sorts: { rating: 'BGG rating', new: 'Newest first', price: 'Most expensive first', cheap: 'Cheapest first', hard: 'Most complex first', title: 'By title' },
    none: 'No such game on the list.', folk: 'Not quite board games', folkHint: 'Folk and classic games.', top: 'My top 10', figures: 'In numbers', min: 'min', bestFor: 'best with',
    weight: 'Complexity', of5: 'of 5', rank: 'BGG rank', year: 'Year', added: 'On the list since', price: 'Price', genre: 'Genre', time: 'Playing time', players: 'Players', free: 'free', bc: 'BC',
    isOwn: 'I own it', isPlayed: 'played', notPlayed: 'not played yet', wished: 'on the wishlist', boxes: (n) => `My boxes: ${n}`, noBoxes: (n) => `Not mine yet: ${n}`, custom: 'custom', soon: (y) => `out in ${y}`, ownBadge: 'owned', close: 'Close', link: 'Open on BoardGameGeek', other: 'More about the game', collection: 'My collection on BGG',
    worth: 'My collection costs', wishWorth: 'The wishlist costs', hundred: 'Played from the BGG top 100', average: 'Average BGG rating', dear: 'Most expensive I own', heavy: 'Most complex I have played', best: 'Highest on BGG', old: 'Oldest',
    updated: 'Updated', data: 'Ratings and boxes: BoardGameGeek. Prices are approximate, from my own sheet.', failed: 'The list did not load. Reload the page.',
    game: { one: 'game', other: 'games' },
  },
};
// Prices that are words in the sheet.
const PRICE_WORDS = { 'Безцінно': 'priceless', 'Всі гроші': 'all the money' };

const state = { lang: savedLang(), show: 'all', sort: 'rating', q: '', budget: '' };
const COLLECTION = 'https://boardgamegeek.com/collection/user/PivDen2000?subtype=boardgame&ff=1';
const BUDGETS = [300, 500, 1000, 1500, 2000, 3000, 5000];
let data;
const t = () => STRINGS[state.lang];
const count = (n) => plural(n, t().game, state.lang);
// 99 stands for an open range such as "4+".
const span = ([a, b] = []) => (!a ? '' : b === 99 ? `${a}+` : a === b || !b ? `${a}` : `${a}–${b}`);
const year = (y) => (y < 0 ? `${-y} ${t().bc}` : y);
// Games added only for the wishlist live on the wishlist page.
const listed = (g) => !g.wishOnly;
const is = { all: listed, played: (g) => listed(g) && g.played, unplayed: (g) => listed(g) && !g.played, own: (g) => listed(g) && g.own, notOwn: (g) => listed(g) && !g.own, wish: (g) => g.wish && !g.own };
const cost = (g) => (typeof g.price === 'number' ? g.price : 0);
const money = (n) => `${num(n, state.lang)} ₴`;
const price = (g) => (g.price === undefined ? '' : g.price === 0 ? t().free : typeof g.price === 'number' ? money(g.price) : state.lang === 'uk' ? g.price.toLowerCase() : PRICE_WORDS[g.price] ?? g.price);

const ORDERS = {
  new: (a, b) => b.order - a.order,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  price: (a, b) => cost(b) - cost(a),
  cheap: (a, b) => (cost(a) || Infinity) - (cost(b) || Infinity) || 0,
  hard: (a, b) => (b.weight ?? 0) - (a.weight ?? 0),
  title: (a, b) => a.name.localeCompare(b.name, state.lang),
};
function selection() {
  const q = fold(state.q);
  const max = Number(state.budget);
  return data.games.filter((g) => (q && !g.wishOnly ? fold(`${g.name} ${g.bgg ?? ''}`).includes(q) : is[state.show](g)) && (!max || (typeof g.price === 'number' && g.price <= max))).sort(ORDERS[state.sort]);
}

const star = (g) => (g.rating ? `<b class="imdb" aria-label="BGG ${g.rating}">★ ${one(g.rating, state.lang)}</b>` : '');
const tile = (g, badge = '') => `<a class="tile" href="#${g.id}">
  <span class="poster">${g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : `<span class="noposter">${esc(g.name)}</span>`}${badge}</span>
  <span class="name">${esc(g.name)}</span>
  <span class="meta">${star(g)}${price(g) ? `<span>${esc(price(g))}</span>` : ''}</span></a>`;

const sortOptions = () => Object.entries(t().sorts).map(([k, text]) => `<option value="${k}"${state.sort === k ? ' selected' : ''}>${text}</option>`).join('');
const badge = (g) => (state.show !== 'own' && g.own ? `<i class="home">${t().ownBadge}</i>` : '');

const collectionLink = (filter = '') => `<a class="collection" href="${esc(COLLECTION + filter)}" target="_blank" rel="noopener">${t().collection} ↗</a>`;

function results() {
  const list = selection();
  const main = list.filter((g) => !g.folk);
  const folk = list.filter((g) => g.folk);
  const grid = (games) => `<div class="grid">${games.map((g) => tile(g, badge(g))).join('')}</div>`;
  $('#results').innerHTML = `<div class="total">${count(list.length)}${state.show === 'own' ? collectionLink('&own=1') : ''}</div>
    ${main.length ? grid(main) : ''}${list.length ? '' : `<p class="empty">${t().none}</p>`}
    ${folk.length ? `<section class="folk"><h2>${t().folk} <small>${folk.length}</small></h2><p class="hint">${t().folkHint}</p>${grid(folk)}</section>` : ''}`;
}

function figures() {
  const s = t();
  const played = data.games.filter((g) => g.played);
  const rated = played.filter((g) => g.rating);
  const own = data.games.filter(is.own);
  const sum = (list) => money(list.reduce((a, g) => a + cost(g), 0));
  const facts = [[sum(own), s.worth], [sum(data.games.filter(is.wish)), s.wishWorth], [played.filter((g) => g.rank <= 100).length, s.hundred], [one(rated.reduce((a, g) => a + g.rating, 0) / rated.length, state.lang), s.average]];
  const top = (list, value, text) => rows([...list].sort((a, b) => value(b) - value(a)).slice(0, 7).map((g) => [g.name, value(g), text(g), `#${g.id}`]));
  const block = (head, html) => `<section><h2>${head}</h2>${html}</section>`;
  const old = played.filter((g) => g.year && g.year < 1990);
  const f1 = (n) => one(n, state.lang);
  return `<section class="figures"><h2>${s.figures}</h2><dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl></section>
    <div class="columns">${block(s.dear, top(own, cost, (g) => money(cost(g))))}${block(s.heavy, top(played.filter((g) => g.weight), (g) => g.weight, (g) => f1(g.weight)))}
    ${block(s.best, top(rated, (g) => g.rating, (g) => f1(g.rating)))}${block(s.old, top(old, (g) => 2030 - g.year, (g) => year(g.year)))}</div>`;
}

const date = (d) => new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`)).replace(/ р\.$/, '');

// A game with many sets lists the boxes I own, then the rest: custom copies and boxes I do not have.
function boxes(list) {
  const s = t();
  // A custom copy carries a sticker among my boxes and looks a little grey among the missing ones.
  const box = (b, sticker) => `<a class="${sticker ? '' : b.have === 'custom' ? 'custom' : 'missing'}" href="https://boardgamegeek.com/boardgame/${b.id}" target="_blank" rel="noopener"><span class="cover"><img src="${esc(b.image)}" alt="" loading="lazy">${sticker && b.have === 'custom' ? `<i class="sticker">${s.custom}</i>` : ''}</span><span>${esc(b.name)}</span>${b.year ? `<small>${s.soon(b.year)}</small>` : ''}</a>`;
  const mine = list.filter((b) => b.have);
  const rest = list.filter((b) => b.have !== true).sort((a, b) => (b.have === 'custom') - (a.have === 'custom'));
  return `<h3>${s.boxes(mine.length)}</h3><div class="boxes">${mine.map((b) => box(b, true)).join('')}</div>
    <h3>${s.noBoxes(rest.length)}</h3><div class="boxes">${rest.map((b) => box(b)).join('')}</div>`;
}

function genre(g) {
  const names = g.genre.split(/\s*,\s*/).map((n) => n.replace(/^./, (c) => c.toUpperCase()));
  return names.map((n) => (state.lang === 'en' ? GENRES[n] ?? n : n)).join(', ');
}

function card(g) {
  const s = t();
  const status = [g.own && s.isOwn, g.played ? s.isPlayed : s.notPlayed, g.wish && !g.own && s.wished].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
  const best = g.best && span(g.best);
  const facts = [
    g.genre && [s.genre, genre(g)],
    price(g) && [s.price, price(g)],
    g.players && [s.players, `${span(g.players)}${best && best !== span(g.players) ? ` (${s.bestFor} ${best})` : ''}`],
    g.time && [s.time, `${span(g.time)} ${s.min}`],
    g.weight && [s.weight, `${one(g.weight, state.lang)} ${s.of5}`], g.rank && [s.rank, num(g.rank, state.lang)], g.year && [s.year, year(g.year)],
    [s.added, date(g.added)],
  ].filter(Boolean);
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${g.image ? `<img src="${esc(g.image)}" alt="">` : ''}
    <div class="head"><h2>${esc(g.name)}</h2>
      <p class="scores">${star(g)}</p></div>
    <div class="info"><p class="hot">${status}</p>
      <ul>${facts.map(([k, v]) => `<li>${k}: <b>${esc(v)}</b></li>`).join('')}</ul>
      ${g.boxes ? boxes(g.boxes) : ''}
      <a class="button solid" href="${esc(g.url ?? `https://boardgamegeek.com/boardgame/${g.id}`)}" target="_blank" rel="noopener">${g.url ? s.other : s.link}</a></div>`;
}

const budgetOptions = () => [['', t().any], ...BUDGETS.map((n) => [`${n}`, money(n)])]
  .map(([v, text]) => `<option value="${v}"${v === state.budget ? ' selected' : ''}>${text}</option>`).join('');

function render() {
  const s = t();
  renderSections('games', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  const total = (k) => data.games.filter(is[k]).length;
  $('#tagline').innerHTML = `${count(total('all'))}, ${s.played.toLowerCase()} ${total('played')}, ${s.own.toLowerCase()} ${total('own')}<br>${collectionLink()}`;
  $('#main').innerHTML = `<section class="best"><h2>${s.top}</h2><div class="podium">${data.top.map((id, i) => tile(data.games.find((g) => g.id === id), `<i class="rank">${i + 1}</i>`)).join('')}</div></section>
    <form class="filters" id="filters">
      <div class="types" role="group">${Object.entries(s.shows).map(([k, text]) => `<button type="button" data-show="${k}" aria-pressed="${state.show === k}">${text}</button>`).join('')}</div>
      <div class="selects"><label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label>
        <label><span>${s.budget}</span><select name="budget">${budgetOptions()}</select></label>
        <label><span>${s.sort}</span><select name="sort">${sortOptions()}</select></label></div>
    </form>
    <div id="results" aria-live="polite"></div>
    ${figures()}`;
  results();
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.data}</p>${moreProjects(state.lang)}`;
}

export async function start() {
  state.lang = savedLang();
  on('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lang) {
      state.lang = b.dataset.lang;
      saveLang(state.lang);
      render();
    } else if (b.dataset.show) {
      state.show = b.dataset.show;
      for (const el of document.querySelectorAll('[data-show]')) el.setAttribute('aria-pressed', el === b);
      results();
    }
  });
  on('input', (e) => {
    if (!e.target.closest('#filters')) return;
    state[e.target.name] = e.target.value;
    results();
  });
  on('submit', (e) => {
    if (e.target.id !== 'filters') return;
    e.preventDefault();
    document.activeElement.blur();
  });

  try {
    if (!data) {
      data = await load('games');
      data.games.forEach((g, i) => { g.order = i; });
    }
    render();
    setupCard((id) => data.games.find((g) => g.id === id), card);
  } catch (err) {
    console.error(err);
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
  }
}
