import { $, LOCALES, esc, fold, num, one, plural, renderSections, rows, savedLang, saveLang, setupCard } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Настолки', ask: 'Скільки вас?', own: 'Удома', played: 'Грав', wish: 'Хочу', all: 'Усі', search: 'Назва гри',
    time: 'Час на гру', anyTime: 'Будь-який', upTo: (m) => `До ${m} хв`, type: 'Тип', anyType: 'Будь-який', sort: 'Порядок',
    sorts: { rating: 'Рейтинг BGG', new: 'Нещодавно додані', easy: 'Спершу прості', hard: 'Спершу складні', title: 'За назвою' },
    types: { strategy: 'Стратегія', family: 'Сімейна', party: 'Для компанії', abstract: 'Абстрактна', thematic: 'Тематична', card: 'Колекційна карткова', kids: 'Дитяча', war: 'Варгейм' },
    roll: 'Кинути кубик', none: 'Такої гри немає. Зміни кількість гравців або час.', top: 'Мій топ 10', figures: 'У цифрах',
    min: 'хв', people: 'гравців', bestFor: 'найкраще', weight: 'Складність', of5: 'з 5', rank: 'Місце на BGG', year: 'Рік', genre: 'Жанр', added: 'У списку з', bc: 'до н. е.',
    isOwn: 'Є вдома', isPlayed: 'вже грав', notPlayed: 'ще не грав', wished: (n) => `хочу, ${n} з 10`, close: 'Закрити', link: 'Відкрити на BoardGameGeek', other: 'Докладніше про гру',
    hundred: 'Зіграно з топ-100 BGG', average: 'Середній рейтинг BGG', byType: 'За типом', heavy: 'Найскладніші, у які грав', best: 'Найвищий рейтинг BGG', old: 'Найдавніші',
    updated: 'Оновлено', data: 'Рейтинги, коробки й правила: BoardGameGeek.', source: 'Код', failed: 'Список не завантажився. Онови сторінку.', homeBadge: 'удома',
    game: { one: 'гра', few: 'гри', many: 'ігор', other: 'гри' },
  },
  en: {
    brand: 'Board games', ask: 'How many of you?', own: 'At home', played: 'Played', wish: 'Wanted', all: 'All', search: 'Game title',
    time: 'Playing time', anyTime: 'Any', upTo: (m) => `Up to ${m} min`, type: 'Type', anyType: 'Any', sort: 'Order',
    sorts: { rating: 'BGG rating', new: 'Recently added', easy: 'Simplest first', hard: 'Most complex first', title: 'By title' },
    types: { strategy: 'Strategy', family: 'Family', party: 'Party', abstract: 'Abstract', thematic: 'Thematic', card: 'Collectible cards', kids: 'Children’s', war: 'Wargame' },
    roll: 'Roll the die', none: 'No such game. Change the number of players or the time.', top: 'My top 10', figures: 'In numbers',
    min: 'min', people: 'players', bestFor: 'best with', weight: 'Complexity', of5: 'of 5', rank: 'BGG rank', year: 'Year', genre: 'Genre', added: 'On the list since', bc: 'BC',
    isOwn: 'At home', isPlayed: 'played', notPlayed: 'not played yet', wished: (n) => `wanted, ${n} of 10`, close: 'Close', link: 'Open on BoardGameGeek', other: 'More about the game',
    hundred: 'Played from the BGG top 100', average: 'Average BGG rating', byType: 'By type', heavy: 'Most complex I have played', best: 'Highest on BGG', old: 'Oldest',
    updated: 'Updated', data: 'Ratings, boxes and rules: BoardGameGeek.', source: 'Source code', failed: 'The list did not load. Reload the page.', homeBadge: 'at home',
    game: { one: 'game', other: 'games' },
  },
};
const PIPS = { 1: [4], 2: [1, 7], 3: [1, 4, 7], 4: [1, 2, 6, 7], 5: [1, 2, 4, 6, 7], 6: [1, 2, 3, 5, 6, 7] };
const TIMES = ['20', '30', '60', '90'];

const state = { lang: savedLang(), players: 0, show: 'own', time: '', type: '', sort: 'rating', q: '' };
let data;
const t = () => STRINGS[state.lang];
const count = (n) => plural(n, t().game, state.lang);
// 99 stands for an open range such as "4+".
const span = ([a, b] = []) => (!a ? '' : b === 99 ? `${a}+` : a === b || !b ? `${a}` : `${a}–${b}`);
const year = (y) => (y < 0 ? `${-y} ${t().bc}` : y);
const is = { own: (g) => g.own, played: (g) => g.played, wish: (g) => g.wish && !g.own, all: () => true };
const fits = (g, n) => !n || (g.players && g.players[0] <= n && (n === 7 ? g.players[1] >= 7 : g.players[1] >= n));

function selection() {
  const q = fold(state.q);
  const list = data.games.filter((g) => (q ? fold(`${g.name} ${g.bgg ?? ''}`).includes(q) : is[state.show](g)) && fits(g, state.players)
    && (!state.time || (g.time && g.time[0] <= Number(state.time))) && (!state.type || g.types?.includes(state.type)));
  const orders = {
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    new: (a, b) => b.order - a.order,
    easy: (a, b) => (a.weight ?? 9) - (b.weight ?? 9),
    hard: (a, b) => (b.weight ?? 0) - (a.weight ?? 0),
    title: (a, b) => a.name.localeCompare(b.name, state.lang),
  };
  const wishFirst = state.show === 'wish' && state.sort === 'rating' ? (a, b) => b.wish - a.wish : () => 0;
  return list.sort((a, b) => wishFirst(a, b) || orders[state.sort](a, b));
}

const star = (g) => (g.rating ? `<b class="imdb" aria-label="BGG ${g.rating}">★ ${one(g.rating, state.lang)}</b>` : '');
const tile = (g, badge = '') => `<a class="tile" href="#${g.id}">
  <span class="poster">${g.image ? `<img src="${esc(g.image)}" alt="" loading="lazy">` : `<span class="noposter">${esc(g.name)}</span>`}${badge}</span>
  <span class="name">${esc(g.name)}</span>
  <span class="meta">${star(g)}${g.players ? `<span>${span(g.players)} ${t().people}</span>` : ''}${g.time ? `<span>${span(g.time)} ${t().min}</span>` : ''}</span></a>`;

const die = (n) => (n === 7
  ? `<button type="button" class="die more" data-die="7" aria-label="7+" aria-pressed="${state.players === 7}">7+</button>`
  : `<button type="button" class="die" data-die="${n}" aria-label="${n}" aria-pressed="${state.players === n}">${PIPS[n].map((p) => `<i class="p${p}"></i>`).join('')}</button>`);
const select = (name, options) => `<label><span>${t()[name]}</span><select name="${name}">${options.map(([value, text]) => `<option value="${value}"${state[name] === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;

function results() {
  const s = t();
  const list = selection();
  $('.dice').classList.toggle('none', !state.players);
  $('#results').innerHTML = `<div class="found"><span>${count(list.length)}</span>${list.length > 1 ? `<button type="button" class="button roll" data-roll>${s.roll}</button>` : ''}</div>
    ${list.length ? `<div class="grid">${list.map((g) => tile(g, g.own && state.show !== 'own' ? `<i class="home">${s.homeBadge}</i>` : '')).join('')}</div>` : `<p class="empty">${s.none}</p>`}`;
}

function figures() {
  const s = t();
  const played = data.games.filter((g) => g.played);
  const rated = played.filter((g) => g.rating);
  const facts = [[data.games.filter((g) => g.own).length, s.own], [played.length, s.played], [played.filter((g) => g.rank <= 100).length, s.hundred], [one(rated.reduce((a, g) => a + g.rating, 0) / rated.length, state.lang), s.average]];
  const types = Object.keys(s.types).map((k) => [s.types[k], played.filter((g) => g.types?.includes(k)).length]).filter((r) => r[1]).sort((a, b) => b[1] - a[1]);
  const top = (list, value, text) => rows([...list].sort((a, b) => value(b) - value(a)).slice(0, 7).map((g) => [g.name, value(g), text(g), `#${g.id}`]));
  const block = (head, html) => `<section><h2>${head}</h2>${html}</section>`;
  const old = played.filter((g) => g.year && g.year < 1990);
  const f1 = (n) => one(n, state.lang);
  return `<section class="figures"><h2>${s.figures}</h2><dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl></section>
    <div class="columns">${block(s.byType, rows(types))}${block(s.heavy, top(played.filter((g) => g.weight), (g) => g.weight, (g) => f1(g.weight)))}
    ${block(s.best, top(rated, (g) => g.rating, (g) => f1(g.rating)))}${block(s.old, top(old, (g) => 2030 - g.year, (g) => year(g.year)))}</div>`;
}

const date = (d) => new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`)).replace(/ р\.$/, '');

function card(g) {
  const s = t();
  const status = [g.own && s.isOwn, g.played ? s.isPlayed : s.notPlayed, g.wish && !g.own && s.wished(g.wish)].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase());
  const best = g.best && span(g.best);
  const facts = [
    g.weight && [s.weight, `${one(g.weight, state.lang)} ${s.of5}`], g.rank && [s.rank, num(g.rank, state.lang)], g.year && [s.year, year(g.year)],
    state.lang === 'uk' && g.genre && [s.genre, g.genre], [s.added, date(g.added)],
  ].filter(Boolean);
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${g.image ? `<img src="${esc(g.image)}" alt="">` : ''}
    <div class="head"><h2>${esc(g.name)}</h2>
      <p class="other">${[g.players && `${span(g.players)} ${s.people}${best && best !== span(g.players) ? ` (${s.bestFor} ${best})` : ''}`, g.time && `${span(g.time)} ${s.min}`].filter(Boolean).join(', ')}</p>
      <p class="scores">${star(g)}</p></div>
    <div class="info"><p class="hot">${status}</p>
      <ul>${facts.map(([k, v]) => `<li>${k}: <b>${esc(v)}</b></li>`).join('')}</ul>
      <a class="button solid" href="${esc(g.url ?? `https://boardgamegeek.com/boardgame/${g.id}`)}" target="_blank" rel="noopener">${g.url ? s.other : s.link}</a></div>`;
}

function render() {
  const s = t();
  renderSections('games', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  const total = (k) => data.games.filter(is[k]).length;
  $('#tagline').textContent = `${count(data.games.length)}, ${s.played.toLowerCase()} ${total('played')}, ${s.own.toLowerCase()} ${total('own')}`;
  $('#main').innerHTML = `<section class="ask"><h2>${s.ask}</h2><div class="dice" role="group">${[1, 2, 3, 4, 5, 6, 7].map(die).join('')}</div></section>
    <form class="filters" id="filters">
      <div class="types" role="group">${Object.keys(is).map((k) => `<button type="button" data-show="${k}" aria-pressed="${state.show === k}">${s[k]}</button>`).join('')}</div>
      <div class="selects">${select('time', [['', s.anyTime], ...TIMES.map((m) => [m, s.upTo(m)])])}${select('type', [['', s.anyType], ...Object.entries(s.types)])}${select('sort', Object.entries(s.sorts))}
        <label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label></div>
    </form>
    <div id="results" aria-live="polite"></div>
    <section class="best"><h2>${s.top}</h2><div class="podium">${data.top.map((id, i) => tile(data.games.find((g) => g.id === id), `<i class="rank">${i + 1}</i>`)).join('')}</div></section>
    ${figures()}`;
  results();
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.data}</p><p><a href="https://github.com/DenysPiven/Kinoteka">${s.source}</a><a href="https://t.me/${data.channel}">Telegram</a></p>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const press = (key) => { for (const el of document.querySelectorAll(`[data-${key}]`)) el.setAttribute('aria-pressed', String(state[key === 'die' ? 'players' : key]) === el.dataset[key]); };
  if (b.dataset.lang) {
    state.lang = b.dataset.lang;
    saveLang(state.lang);
    render();
  } else if (b.dataset.die) {
    state.players = state.players === Number(b.dataset.die) ? 0 : Number(b.dataset.die);
    press('die');
    results();
  } else if (b.dataset.show) {
    state.show = b.dataset.show;
    press('show');
    results();
  } else if ('roll' in b.dataset) {
    const list = selection();
    b.classList.add('spin');
    setTimeout(() => {
      b.classList.remove('spin');
      location.hash = list[Math.floor(Math.random() * list.length)].id;
    }, 450);
  }
});
document.addEventListener('input', (e) => {
  if (!e.target.closest('#filters')) return;
  state[e.target.name] = e.target.value;
  results();
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'filters') return;
  e.preventDefault();
  document.activeElement.blur();
});

try {
  const res = await fetch('../data/games.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  data = await res.json();
  data.games.forEach((g, i) => { g.order = i; });
  render();
  setupCard((id) => data.games.find((g) => g.id === id), card);
} catch (err) {
  console.error(err);
  $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
}
