import { $, esc, load, num, on, one, plural, renderSections, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Вішліст', tagline: 'Обери, що подарувати або зробити разом', search: 'Назва',
    types: { all: 'Усе', things: 'Речі', games: 'Настілки', life: 'Враження' }, budget: 'Бюджет', any: 'Будь-який', upTo: 'до', sort: 'Порядок',
    sorts: { rating: 'За рейтингом BGG', dear: 'Спершу дорожчі', cheap: 'Спершу дешевші', mixed: 'Упереміш' }, none: 'Для вражень ціни ще немає. Вибери будь-який бюджет.',
    buy: 'Де купити', more: 'Докладніше', bgg: 'Відкрити на BoardGameGeek', photo: 'Фото та ліцензія: Вікісховище', close: 'Закрити',
    prices: 'Ціни станом на 17 грудня 2026 року.', failed: 'Список не завантажився. Онови сторінку.', wish: { one: 'бажання', few: 'бажання', many: 'бажань', other: 'бажання' },
    pick: (name) => `Вибрати: ${name}`, picked: 'Вибрано', unpick: 'Скинути', copy: 'Копіювати', copied: 'Скопійовано', copyFailed: 'Не вийшло',
  },
  en: {
    brand: 'Wishlist', tagline: 'Pick a present or something to do together', search: 'Title',
    types: { all: 'All', things: 'Things', games: 'Board games', life: 'Experiences' }, budget: 'Budget', any: 'Any', upTo: 'up to', sort: 'Order',
    sorts: { rating: 'By BGG rating', dear: 'Dearest first', cheap: 'Cheapest first', mixed: 'Mixed' }, none: 'Experiences have no prices yet. Choose any budget.',
    buy: 'Where to buy', more: 'Read more', bgg: 'Open on BoardGameGeek', photo: 'Photo and licence: Wikimedia Commons', close: 'Close',
    prices: 'Prices are from 17 December 2026.', failed: 'The list did not load. Reload the page.', wish: { one: 'wish', other: 'wishes' },
    pick: (name) => `Pick ${name}`, picked: 'Picked', unpick: 'Clear', copy: 'Copy', copied: 'Copied', copyFailed: 'Copy failed',
  },
};
const BOW = `<svg class="bow" viewBox="0 0 1200 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#b3122f" d="M-900 88h3000v36H-900z"/><path fill="#d4304c" d="M-900 94h3000v5H-900z"/><g class="loop"><path fill="#960f27" d="M590 110 520 205l34-6 14 10 46-92zM610 110l70 95-34-6-14 10-46-92z"/><path fill="#b3122f" d="M600 105C560 30 470 0 448 40c-18 34 6 100 34 104 40 6 90-16 118-39zM600 105c40-75 130-105 152-65 18 34-6 100-34 104-40 6-90-16-118-39z"/><path fill="#7a0b1f" d="M590 103c-40-38-88-58-104-40-12 15 2 48 18 50 26 3 62-2 86-10zM610 103c40-38 88-58 104-40 12 15-2 48-18 50-26 3-62-2-86-10z"/><rect x="578" y="80" width="44" height="50" rx="10" fill="#d4304c"/></g></svg>`;
const state = { lang: savedLang(), type: 'all', budget: '', sort: 'dear', q: '' };
let personal;
let wishes;
const t = () => STRINGS[state.lang];
const title = (w) => (state.lang === 'en' && w.en) || w.title;
const price = (w) => (w.price ? `${num(w.price, state.lang)} ₴` : '');
const star = (w) => (w.rating ? `<b class="imdb" aria-label="BGG ${w.rating}">★ ${one(w.rating, state.lang)}</b>` : '');

// The board game wishlist comes from the board game section, best rated first.
async function boardGames() {
  const data = await load('games').catch(() => ({ games: [] }));
  return data.games.filter((g) => g.wish && !g.own).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).map((g) => ({
    id: `bgg-${g.id}`, title: g.name, group: 'games', price: typeof g.price === 'number' ? g.price : undefined,
    img: g.image, link: g.url ?? `https://boardgamegeek.com/boardgame/${g.id}`, rating: g.rating,
  }));
}


const ORDERS = {
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  mixed: () => 0,
  cheap: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
  dear: (a, b) => (b.price ?? 0) - (a.price ?? 0),
};
// The tile links to the shop or the game, so Ctrl or Cmd opens it in a new tab; a plain click opens the card.
const tile = (w) => `<div class="pick"><a class="tile${w.photo ? ' photo' : ''}" href="${esc(w.link || `#${w.id}`)}" data-id="${esc(w.id)}" target="_blank" rel="noopener"><span class="poster"><img src="${esc(w.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
  <span class="name">${esc(title(w))}</span><span class="meta">${star(w)}${price(w) ? `<span>${price(w)}</span>` : ''}</span></a>
  <button type="button" class="tick" data-pick="${esc(w.id)}" aria-pressed="${picks.has(w.id)}" aria-label="${esc(t().pick(title(w)))}"></button></div>`;

/* Tick wishes and copy them as text */

const picks = new Set();
function loadPicks() {
  try {
    for (const id of JSON.parse(localStorage.getItem('wish-picks')) ?? []) if (wishes.some((w) => w.id === id)) picks.add(id);
  } catch { /* storage can be unavailable */ }
}
function savePicks() {
  try { localStorage.setItem('wish-picks', JSON.stringify([...picks])); } catch { /* not critical */ }
}
const pickedText = () => wishes.filter((w) => picks.has(w.id)).sort(ORDERS[state.sort])
  .map((w) => [title(w), price(w), w.link].filter(Boolean).join(', ')).join('\n');

function renderPicked() {
  const s = t();
  const bar = $('#picked');
  bar.hidden = !picks.size;
  bar.innerHTML = `<span role="status">${s.picked}: ${picks.size}</span><button type="button" class="button" data-unpick>${s.unpick}</button><button type="button" class="button solid" data-copy>${s.copy}</button>`;
}

async function copyPicks(button) {
  let done = true;
  // The older command runs the copy listener below, for browsers without the clipboard API.
  try { await navigator.clipboard.writeText(pickedText()); } catch { done = document.execCommand('copy'); }
  button.textContent = done ? t().copied : t().copyFailed;
}

const sortOptions = () => Object.entries(t().sorts).filter(([k]) => k !== 'rating' || state.type === 'games')
  .map(([k, text]) => `<option value="${k}"${k === state.sort ? ' selected' : ''}>${text}</option>`).join('');

function results() {
  const limit = Number(state.budget);
  const q = state.q.trim().toLowerCase();
  const list = wishes.filter((w) => (q ? `${w.title} ${w.en ?? ''}`.toLowerCase().includes(q) : state.type === 'all' || w.group === state.type) && (!limit || (w.price && w.price <= limit))).sort(ORDERS[state.sort]);
  $('#results').innerHTML = `<div class="total">${plural(list.length, t().wish, state.lang)}</div>
    ${list.length ? `<div class="grid">${list.map(tile).join('')}</div>` : `<p class="empty">${t().none}</p>`}`;
}

function card(w) {
  const s = t();
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    <img${w.photo ? ' class="photo big"' : ''} src="${esc(w.img)}" alt="" referrerpolicy="no-referrer">
    <div class="head"><h2>${esc(title(w))}</h2><p class="scores">${star(w)}${price(w) ? `<span>${price(w)}</span>` : ''}</p></div>
    <div class="info"><div class="links">${w.link ? `<a class="button solid" href="${esc(w.link)}" target="_blank" rel="noopener">${w.group === 'things' ? s.buy : w.group === 'games' ? s.bgg : s.more}</a>` : ''}</div>
      ${w.credit ? `<p class="credit"><a href="${esc(w.credit)}" target="_blank" rel="noopener">${s.photo}</a></p>` : ''}</div>`;
}

function render() {
  const s = t();
  renderSections('wishlist', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  $('#tagline').textContent = s.tagline;
  $('#reel').innerHTML = BOW;
  $('#footer').innerHTML = `${wishes ? `<p>${s.prices}</p>` : ''}${moreProjects(state.lang)}`;
  if (!wishes) return;
  const options = (items, now) => items.map(([k, text]) => `<option value="${k}"${k === now ? ' selected' : ''}>${text}</option>`).join('');
  $('#main').innerHTML = `<form class="filters" id="filters">
      <div class="types" role="group">${Object.entries(s.types).map(([k, text]) => `<button type="button" data-type="${k}" aria-pressed="${state.type === k}">${text}</button>`).join('')}</div>
      <div class="selects"><label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label>
        <label><span>${s.budget}</span><select name="budget">${options([['', s.any], ...[500, 1000, 1500, 2000, 5000].map((n) => [`${n}`, `${s.upTo} ${num(n, state.lang)} ₴`])], state.budget)}</select></label>
        <label><span>${s.sort}</span><select name="sort">${sortOptions()}</select></label></div>
    </form>
    <div id="results" aria-live="polite"></div><div class="picked" id="picked"></div>`;
  results();
  renderPicked();
}

async function show(list) {
  personal = list;
  wishes = [...list, ...await boardGames()];
  loadPicks();
  render();
  setupCard((id) => wishes.find((w) => w.id === id), card);
}

export async function start() {
  state.lang = savedLang();
  on('click', (e) => {
    const tileLink = e.target.closest('.tile[data-id]');
    if (tileLink && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && e.button === 0) {
      e.preventDefault();
      location.hash = tileLink.dataset.id;
      return;
    }
    const b = e.target.closest('button');
    if (b?.dataset.lang) {
      state.lang = b.dataset.lang;
      saveLang(state.lang);
      render();
    } else if (b?.dataset.type) {
      // Board games open best rated first; the rating order exists only for them.
      if (b.dataset.type === 'games') state.sort = 'rating';
      else if (state.sort === 'rating') state.sort = 'dear';
      state.type = b.dataset.type;
      $('[name=sort]').innerHTML = sortOptions();
      for (const el of document.querySelectorAll('[data-type]')) el.setAttribute('aria-pressed', el === b);
      results();
    } else if (b?.dataset.pick) {
      if (!picks.delete(b.dataset.pick)) picks.add(b.dataset.pick);
      b.setAttribute('aria-pressed', picks.has(b.dataset.pick));
      savePicks();
      renderPicked();
    } else if (b && 'unpick' in b.dataset) {
      picks.clear();
      for (const el of document.querySelectorAll('[data-pick]')) el.setAttribute('aria-pressed', false);
      savePicks();
      renderPicked();
    } else if (b && 'copy' in b.dataset) {
      copyPicks(b);
    }
  });
  // Ctrl+C copies the ticked wishes unless some text is selected.
  on('copy', (e) => {
    if (!picks.size || String(getSelection())) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', pickedText());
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
    personal ??= await load('wishlist');
  } catch (err) {
    console.error(err);
    render();
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
    return;
  }
  await show(personal);
}
