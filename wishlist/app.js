import { $, esc, load, num, on, plural, renderSections, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Вішліст', tagline: 'Обери, що подарувати або зробити разом', password: 'Пароль', open: 'Відкрити', wrong: 'Пароль не підходить.',
    types: { all: 'Усе', things: 'Речі', games: 'Настілки', life: 'Враження' }, budget: 'Бюджет', any: 'Будь-який', upTo: 'до', sort: 'Порядок',
    sorts: { mixed: 'Упереміш', cheap: 'Спершу дешевші', dear: 'Спершу дорожчі' }, none: 'Для вражень ціни ще немає. Вибери будь-який бюджет.',
    players: 'Гравців', time: 'Час', min: 'хв', buy: 'Де купити', find: 'Знайти в магазинах', more: 'Докладніше', about: 'Про гру', photo: 'Фото та ліцензія: Вікісховище', close: 'Закрити',
    prices: 'Ціни на речі станом на 17 грудня 2026 року, на настілки приблизні.', failed: 'Список не завантажився. Онови сторінку.', wish: { one: 'бажання', few: 'бажання', many: 'бажань', other: 'бажання' },
  },
  en: {
    brand: 'Wishlist', tagline: 'Pick a present or something to do together', password: 'Password', open: 'Open', wrong: 'That password does not fit.',
    types: { all: 'All', things: 'Things', games: 'Board games', life: 'Experiences' }, budget: 'Budget', any: 'Any', upTo: 'up to', sort: 'Order',
    sorts: { mixed: 'Mixed', cheap: 'Cheapest first', dear: 'Dearest first' }, none: 'Experiences have no prices yet. Choose any budget.',
    players: 'Players', time: 'Time', min: 'min', buy: 'Where to buy', find: 'Find in shops', more: 'Read more', about: 'About the game', photo: 'Photo and licence: Wikimedia Commons', close: 'Close',
    prices: 'Prices of things are from 17 December 2026, prices of board games are rough.', failed: 'The list did not load. Reload the page.', wish: { one: 'wish', other: 'wishes' },
  },
};
const BOW = `<svg class="bow" viewBox="0 0 1200 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#b3122f" d="M-900 88h3000v36H-900z"/><path fill="#d4304c" d="M-900 94h3000v5H-900z"/><g class="loop"><path fill="#960f27" d="M590 110 520 205l34-6 14 10 46-92zM610 110l70 95-34-6-14 10-46-92z"/><path fill="#b3122f" d="M600 105C560 30 470 0 448 40c-18 34 6 100 34 104 40 6 90-16 118-39zM600 105c40-75 130-105 152-65 18 34-6 100-34 104-40 6-90-16-118-39z"/><path fill="#7a0b1f" d="M590 103c-40-38-88-58-104-40-12 15 2 48 18 50 26 3 62-2 86-10zM610 103c40-38 88-58 104-40 12 15-2 48-18 50-26 3-62-2-86-10z"/><rect x="578" y="80" width="44" height="50" rx="10" fill="#d4304c"/></g></svg>`;
const KEY = 'wishlist-password';
const state = { lang: savedLang(), type: 'all', budget: '', sort: 'mixed' };
let locked;
let wishes;
const t = () => STRINGS[state.lang];
const title = (w) => (state.lang === 'en' && w.en) || w.title;
const span = ([a, b]) => (b === 99 ? `${a}+` : !b || a === b ? a : `${a}–${b}`);
const price = (w) => (w.price ? `${w.group === 'games' ? '≈ ' : ''}${num(w.price, state.lang)} ₴` : '');

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
async function unlock(password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(locked.salt), iterations: locked.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(locked.iv) }, key, bytes(locked.body));
  return JSON.parse(new TextDecoder().decode(body));
}
const remembered = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (password) => { try { localStorage.setItem(KEY, password); } catch { /* storage can be unavailable */ } };

const ORDERS = {
  mixed: () => 0,
  cheap: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
  dear: (a, b) => (b.price ?? 0) - (a.price ?? 0),
};
const tile = (w) => `<a class="tile${w.photo ? ' photo' : ''}" href="#${w.id}"><span class="poster"><img src="${esc(w.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
  <span class="name">${esc(title(w))}</span><span class="meta">${price(w)}</span></a>`;

function results() {
  const limit = Number(state.budget);
  const list = wishes.filter((w) => (state.type === 'all' || w.group === state.type) && (!limit || (w.price && w.price <= limit))).sort(ORDERS[state.sort]);
  $('#results').innerHTML = `<div class="total">${plural(list.length, t().wish, state.lang)}</div>
    ${list.length ? `<div class="grid">${list.map(tile).join('')}</div>` : `<p class="empty">${t().none}</p>`}`;
}

function card(w) {
  const s = t();
  const facts = [w.players && [s.players, span(w.players)], w.time && [s.time, `${span(w.time)} ${s.min}`]].filter(Boolean);
  const label = { games: s.find, things: s.buy, life: s.more }[w.group];
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    <img${w.photo ? ' class="photo big"' : ''} src="${esc(w.img)}" alt="" referrerpolicy="no-referrer">
    <div class="head"><h2>${esc(title(w))}</h2><p class="scores">${price(w)}</p></div>
    <div class="info">${facts.length ? `<ul>${facts.map(([k, v]) => `<li>${k}: <b>${v}</b></li>`).join('')}</ul>` : ''}
      <div class="links">${w.link ? `<a class="button solid" href="${esc(w.link)}" target="_blank" rel="noopener">${label}</a>` : ''}
      ${w.about ? `<a class="button" href="${esc(w.about)}" target="_blank" rel="noopener">${s.about}</a>` : ''}</div>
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
  if (!wishes) {
    $('#main').innerHTML = `<form class="lock" id="lock"><label for="password">${s.password}</label>
      <div><input id="password" type="password" inputmode="numeric" autocomplete="off" required><button class="button solid">${s.open}</button></div><p id="wrong" role="alert"></p></form>`;
    return;
  }
  const options = (items, now) => items.map(([k, text]) => `<option value="${k}"${k === now ? ' selected' : ''}>${text}</option>`).join('');
  $('#main').innerHTML = `<form class="filters" id="filters">
      <div class="types" role="group">${Object.entries(s.types).map(([k, text]) => `<button type="button" data-type="${k}" aria-pressed="${state.type === k}">${text}</button>`).join('')}</div>
      <div class="selects"><label><span>${s.budget}</span><select name="budget">${options([['', s.any], ...[500, 1000, 2000, 5000].map((n) => [`${n}`, `${s.upTo} ${num(n, state.lang)} ₴`])], state.budget)}</select></label>
        <label><span>${s.sort}</span><select name="sort">${options(Object.entries(s.sorts), state.sort)}</select></label></div>
    </form>
    <div id="results" aria-live="polite"></div>`;
  results();
}

function show(list) {
  wishes = list;
  render();
  setupCard((id) => wishes.find((w) => w.id === id), card);
}

export async function start() {
  state.lang = savedLang();
  on('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.lang) {
      state.lang = b.dataset.lang;
      saveLang(state.lang);
      render();
    } else if (b?.dataset.type) {
      state.type = b.dataset.type;
      for (const el of document.querySelectorAll('[data-type]')) el.setAttribute('aria-pressed', el === b);
      results();
    }
  });
  on('change', (e) => {
    if (!e.target.closest('#filters')) return;
    state[e.target.name] = e.target.value;
    results();
  });
  on('submit', async (e) => {
    if (e.target.id === 'filters') e.preventDefault();
    if (e.target.id !== 'lock') return;
    e.preventDefault();
    const button = $('button', e.target);
    const password = $('#password').value.trim();
    button.disabled = true;
    $('#wrong').textContent = '';
    try {
      const list = await unlock(password);
      remember(password);
      if (e.target.isConnected) show(list);
    } catch {
      if (e.target.isConnected) $('#wrong').textContent = t().wrong;
    }
    button.disabled = false;
  });

  try {
    locked ??= await load('wishlist');
  } catch (err) {
    console.error(err);
    render();
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
    return;
  }
  const saved = remembered();
  if (!wishes && saved) wishes = await unlock(saved).catch(() => undefined);
  if (wishes) show(wishes);
  else render();
}
