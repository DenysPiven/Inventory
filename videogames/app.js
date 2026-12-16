import { $, LOCALES, esc, fold, load, num, on, one, plural, renderSections, rows, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Відеоігри', tagline: (games, hours) => `Зіграно: ${games}, понад ${hours} годин`, played: 'Грав', rest: 'Не грав', all: 'Усі', search: 'Назва гри', sort: 'Порядок',
    sorts: { hours: 'За годинами', last: 'Нещодавно запущені', liked: 'Відгуки в Steam', year: 'Спершу нові', title: 'За назвою' },
    wall: (all, on) => `Кожен піксель це гра з моєї бібліотеки. Світяться ті ${on} із ${all}, у які я справді грав.`,
    none: 'Такої гри в списку немає.', figures: 'У цифрах', h: 'год', hours: 'Награно', last: 'Останній запуск', done: 'Досягнення', year: 'Рік', liked: 'Схвальні відгуки', more: 'Показати ще',
    inPlayed: 'Грав', inRest: 'У бібліотеці, не грав', close: 'Закрити', link: 'Відкрити в Steam', psLink: 'Відкрити в PS Store', trophies: 'Трофеї', platform: 'Платформа', anywhere: 'Усі',
    library: 'Ігор у бібліотеці', share: 'З них зіграно', perfect: 'Пройдено на 100%', cs: 'Часу пішло на дві найбільші гри', longest: 'Найбільше годин', complete: 'Найбільше досягнень', loved: 'Найкращі відгуки в Steam', byYear: 'За роком виходу',
    updated: 'Оновлено', data: 'Години, досягнення й обкладинки: Steam, PlayStation і Battle.net.', failed: 'Список не завантажився. Онови сторінку.',
    game: { one: 'гра', few: 'гри', many: 'ігор', other: 'гри' }, hour: { one: 'година', few: 'години', many: 'годин', other: 'години' },
  },
  en: {
    brand: 'Video games', tagline: (games, hours) => `${games} played, over ${hours} hours`, played: 'Played', rest: 'Not played', all: 'All', search: 'Game title', sort: 'Order',
    sorts: { hours: 'By hours', last: 'Recently launched', liked: 'Steam reviews', year: 'Newest first', title: 'By title' },
    wall: (all, on) => `Every pixel is a game from my library. The lit ones are the ${on} of ${all} I have really played.`,
    none: 'No such game on the list.', figures: 'In numbers', h: 'h', hours: 'Played for', last: 'Last launch', done: 'Achievements', year: 'Year', liked: 'Positive reviews', more: 'Show more',
    inPlayed: 'Played', inRest: 'In the library, not played', close: 'Close', link: 'Open on Steam', psLink: 'Open in PS Store', trophies: 'Trophies', platform: 'Platform', anywhere: 'All',
    library: 'Games in the library', share: 'Played of them', perfect: 'Completed to 100%', cs: 'Time spent on the two biggest games', longest: 'Most hours', complete: 'Most achievements', loved: 'Best Steam reviews', byYear: 'By release year',
    updated: 'Updated', data: 'Hours, achievements and covers: Steam, PlayStation and Battle.net.', failed: 'The list did not load. Reload the page.',
    game: { one: 'game', other: 'games' }, hour: { one: 'hour', other: 'hours' },
  },
};
const PAGE = 120;
const state = { lang: savedLang(), show: 'all', platform: 'any', sort: 'hours', q: '', limit: PAGE };
let data;
const t = () => STRINGS[state.lang];
const count = (n, unit) => plural(n, t()[unit], state.lang);
const hours = (n) => `${!n ? '<1' : n < 10 && n % 1 ? one(n, state.lang) : num(Math.round(n), state.lang)} ${t().h}`;
const percent = (n) => `${Math.round(n)}%`;
// PlayStation tells only roughly when a game was last played, so a date can be a year or a month.
const date = (d) => (d.length === 4 ? `≈ ${d}` : d.length === 7 ? `≈ ${new Intl.DateTimeFormat(LOCALES[state.lang], { month: 'long', year: 'numeric' }).format(new Date(`${d}-15`)).replace(/ р\.$/, '')}` : new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`)).replace(/ р\.$/, ''));
const is = { all: () => true, played: (g) => g.played, rest: (g) => !g.played };
const total = (list) => list.reduce((sum, g) => sum + g.hours, 0);
// "art" replaces a cover that Steam lists but does not have.
const cover = (g) => g.image ?? (g.cover ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.art ?? `${g.steam ?? g.id}/${g.cover}`}` : g.product && `https://store.playstation.com/store/api/chihiro/00_09_000/container/US/en/999/${g.product}/image?w=440&h=440`);

const BADGES = { ps5: 'PS5', bnet: 'Battle.net' }; // Steam is the default and has no badge
// Where a game was played. A copy that was only tried does not count next to one that was played.
const platforms = (g) => Object.keys(g.on).filter((k) => g.on[k].played || !g.played);
const badges = (g) => platforms(g).filter((k) => BADGES[k]).map((k) => `<span class="platform">${BADGES[k]}</span>`).join('');

// Games from other platforms join the Steam library. The same game is shown once, with the hours added up.
function merge(steam, more) {
  const games = steam.games.filter((g) => g.name && !g.tool).map((g) => ({ ...g, on: { steam: g } }));
  const owned = steam.owned + more.games.length;
  let same = 0;
  for (const copy of more.games) {
    copy.played = copy.hours >= 1 || copy.done >= 2;
    const game = games.find((g) => (copy.steam && g.on.steam?.id === copy.steam) || fold(g.name) === fold(copy.name));
    if (!game) {
      games.push({ ...copy, on: { [copy.platform]: copy } });
      continue;
    }
    same++;
    game.on[copy.platform] = copy;
    const copies = Object.values(game.on);
    const played = copies.filter((c) => c.played);
    const counted = played.length ? played : copies;
    const best = [...counted].sort((a, b) => (b.done ?? 0) / (b.of || 1) - (a.done ?? 0) / (a.of || 1))[0];
    Object.assign(game, { played: played.length > 0, hours: total(counted), done: best.done, of: best.of, last: counted.map((c) => c.last ?? '').sort().at(-1) || undefined });
  }
  return { games, owned: owned - same, updated: steam.updated };
}

const ORDERS = {
  hours: (a, b) => Boolean(b.played) - Boolean(a.played) || b.hours - a.hours,
  last: (a, b) => (b.last ?? '').localeCompare(a.last ?? ''),
  liked: (a, b) => (b.liked ?? 0) - (a.liked ?? 0),
  year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
  title: (a, b) => a.name.localeCompare(b.name, state.lang),
};
function selection() {
  const q = fold(state.q);
  return data.games.filter((g) => (state.platform === 'any' || platforms(g).includes(state.platform)) && is[state.show](g) && fold(g.name).includes(q)).sort(ORDERS[state.sort]);
}

// Hours of a game that was only left running say nothing, so they are not shown.
const tile = (g) => `<a class="tile" href="#${g.id}">
  <span class="poster">${cover(g) ? `<img src="${esc(cover(g))}" alt="" loading="lazy">` : `<span class="noposter">${esc(g.name)}</span>`}${badges(g) && `<span class="badges">${badges(g)}</span>`}</span>
  <span class="name">${esc(g.name)}</span>
  ${g.played ? `<span class="meta"><b>${hours(g.hours)}</b>${g.done ? `<span>${g.done}/${g.of}</span>` : ''}</span>` : ''}</a>`;

function results() {
  const list = selection();
  const quiet = state.show === 'rest';
  $('#results').innerHTML = `<div class="total">${count(list.length, 'game')}</div>
    ${list.length ? `<div class="grid${quiet ? ' quiet' : ''}">${list.slice(0, state.limit).map(tile).join('')}</div>` : `<p class="empty">${t().none}</p>`}
    ${list.length > state.limit ? `<button type="button" class="button" data-more>${t().more}</button>` : ''}`;
}

const place = (g) => [...g.id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 10007, 7);
function wall() {
  const played = data.games.filter(is.played);
  // Played games are spread over the wall in a fixed order that depends on their id.
  const cells = [...data.games].sort((a, b) => place(a) - place(b));
  const extra = Math.max(0, data.owned - cells.length);
  return `<div class="wall" aria-hidden="true">${cells.map((g, i) => (g.played ? `<i class="on" title="${esc(g.name)}" style="--p:${Math.round(Math.min(100, 25 + 30 * Math.log10(1 + g.hours)))}%;--d:${(i % 37) * 40}ms"></i>` : '<i></i>')).join('')}${'<i></i>'.repeat(extra)}</div>
    <p class="hint">${t().wall(num(cells.length + extra, state.lang), played.length)}</p>`;
}

function figures() {
  const s = t();
  const played = data.games.filter(is.played);
  const scored = played.filter((g) => g.of && g.done);
  const longest = [...played].sort(ORDERS.hours);
  const facts = [[num(data.owned, state.lang), s.library], [percent((played.length / data.owned) * 100), s.share], [percent((total(longest.slice(0, 2)) / total(played)) * 100), s.cs], [scored.filter((g) => g.done === g.of && g.of > 1).length, s.perfect]];
  const top = (list, value, text) => rows([...list].sort((a, b) => value(b) - value(a)).slice(0, 7).map((g) => [g.name, value(g), text(g), `#${g.id}`]));
  const spans = new Map();
  for (const g of played.filter((x) => x.year)) {
    const from = Math.floor(g.year / 5) * 5;
    spans.set(from, (spans.get(from) ?? 0) + 1);
  }
  const block = (head, html) => `<section><h2>${head}</h2>${html}</section>`;
  return `<section class="figures"><h2>${s.figures}</h2><p class="huge">${count(Math.round(total(played)), 'hour')}</p>
    <dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl></section>
    <div class="columns">${block(s.longest, top(played, (g) => g.hours, (g) => hours(g.hours)))}${block(s.complete, top(scored.filter((g) => g.of > 4), (g) => (g.done / g.of) * 100, (g) => percent((g.done / g.of) * 100)))}
    ${block(s.loved, top(played.filter((g) => g.liked), (g) => g.liked, (g) => percent(g.liked)))}${block(s.byYear, rows([...spans].sort((a, b) => b[0] - a[0]).map(([from, n]) => [`${from}–${from + 4}`, n])))}</div>`;
}

function card(g) {
  const s = t();
  const { steam, ps5 } = g.on;
  const copies = Object.entries(g.on).filter(([, c]) => c.played);
  const progress = (x, label) => x?.played && x.done && [label, `${x.done} / ${x.of}`];
  const facts = [
    g.played && [s.hours, hours(g.hours)], ...(copies.length > 1 ? copies.map(([k, c]) => [BADGES[k] ?? 'Steam', hours(c.hours)]) : []),
    progress(steam, s.done), progress(ps5, s.trophies), g.last && [s.last, date(g.last)],
    g.year && [s.year, g.year], g.liked && [s.liked, percent(g.liked)],
  ].filter(Boolean);
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${cover(g) ? `<img src="${esc(cover(g))}" alt="">` : ''}
    <div class="head"><h2>${esc(g.name)}</h2></div>
    <div class="info"><p class="hot">${g.played ? s.inPlayed : s.inRest} ${badges(g)}</p>
      <ul>${facts.map(([k, v]) => `<li>${k}: <b>${esc(v)}</b></li>`).join('')}</ul>
      ${steam ? `<a class="button solid" href="https://store.steampowered.com/app/${g.id}/" target="_blank" rel="noopener">${s.link}</a>` : ps5 ? `<a class="button solid" href="https://store.playstation.com/en-us/${ps5.product ? `product/${ps5.product}` : `search/${encodeURIComponent(ps5.name)}`}" target="_blank" rel="noopener">${s.psLink}</a>` : ''}</div>`;
}

function render() {
  const s = t();
  const played = data.games.filter(is.played);
  renderSections('videogames', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  $('#tagline').textContent = s.tagline(count(played.length, 'game'), num(Math.floor(total(played) / 1000) * 1000, state.lang));
  $('#main').innerHTML = `${wall()}
    <form class="filters" id="filters">
      <div class="types" role="group">${Object.keys(is).map((k) => `<button type="button" data-show="${k}" aria-pressed="${state.show === k}">${s[k]}</button>`).join('')}</div>
      <div class="selects"><label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label>
        <label><span>${s.platform}</span><select name="platform">${[['any', s.anywhere], ['steam', 'Steam'], ...Object.entries(BADGES).filter(([k]) => data.games.some((g) => g.on[k]))].map(([k, text]) => `<option value="${k}"${state.platform === k ? ' selected' : ''}>${text}</option>`).join('')}</select></label>
        <label><span>${s.sort}</span><select name="sort">${Object.entries(s.sorts).map(([k, text]) => `<option value="${k}"${state.sort === k ? ' selected' : ''}>${text}</option>`).join('')}</select></label></div>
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
      state.limit = PAGE;
      state.sort = state.show === 'rest' ? 'liked' : 'hours';
      $('[name=sort]').value = state.sort;
      for (const el of document.querySelectorAll('[data-show]')) el.setAttribute('aria-pressed', el === b);
      results();
    } else if ('more' in b.dataset) {
      state.limit += PAGE;
      results();
    }
  });
  on('input', (e) => {
    if (!e.target.closest('#filters')) return;
    state[e.target.name] = e.target.value;
    state.limit = PAGE;
    results();
  });
  on('submit', (e) => {
    if (e.target.id !== 'filters') return;
    e.preventDefault();
    document.activeElement.blur();
  });

  try {
    if (!data) {
      const none = { games: [] }; // the section works without them
      data = merge(...await Promise.all([load('videogames'), load('moregames').catch(() => none)]));
    }
    render();
    setupCard((id) => data.games.find((g) => g.id === id), card);
  } catch (err) {
    console.error(err);
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
  }
}
