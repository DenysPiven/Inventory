import { LOCALES, STRINGS, genreName } from './i18n.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const REPO = 'https://github.com/DenysPiven/Kinoteka';

const FILTERS = { q: '', type: 'all', year: '', genre: '', sort: 'recent' };
const state = { lang: initialLang(), tab: 'library', statsYear: '', ...FILTERS };
let data;
let byId;

function initialLang() {
  try {
    const saved = localStorage.getItem('lang');
    if (STRINGS[saved]) return saved;
  } catch { /* storage can be unavailable */ }
  return /^(uk|ru)/.test(navigator.language) ? 'uk' : 'en';
}

/* Formatting */

const t = () => STRINGS[state.lang];
const num = (n) => new Intl.NumberFormat(LOCALES[state.lang]).format(n);
const count = (n, unit) => {
  const forms = t().units[unit];
  return `${num(n)} ${forms[new Intl.PluralRules(LOCALES[state.lang]).select(n)] ?? forms.other}`;
};
const title = (x) => (state.lang === 'uk' && x.uk) || x.en;
const otherTitle = (x) => (state.lang === 'uk' ? x.en : x.uk);
const parseDay = (d) => new Date(`${d}T12:00:00`);
function date(d, short) {
  if (d === 'undated') return t().undated;
  if (d.length === 4) return d;
  return noSuffix(new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: short ? 'short' : 'long', year: short ? undefined : 'numeric' }).format(parseDay(d)));
}
const noSuffix = (s) => s.replace(/ р\.$/, '');
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const month = (d) => (d.length === 4 ? d : capital(noSuffix(new Intl.DateTimeFormat(LOCALES[state.lang], { month: 'long', year: 'numeric' }).format(parseDay(d)))));
const poster = (x, width) => x.poster?.replace(/\._V1_.*$/, `._V1_QL75_UX${width}_.jpg`);

function ranges(list) {
  const out = [];
  for (const n of [...list].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ');
}

function seasonText(v) {
  if (v.upTo) return t().upTo(v.upTo);
  if (!v.seasons?.length) return '';
  const full = v.seasons.filter((n) => !v.cut?.[n]);
  const parts = [];
  if (full.length) parts.push(`${full.length > 1 ? t().seasons : t().season} ${ranges(full)}`);
  for (const [n, [a, b]] of Object.entries(v.cut ?? {})) parts.push(`${t().season} ${n}, ${t().ep} ${a === b ? a : `${a}–${b}`}`);
  return parts.join('; ') + (v.recap ? `, ${t().recap}` : '');
}

/* Data helpers */

const seen = () => data.titles.filter((x) => x.views.length);
const latest = (x, year) => x.views.filter((v) => !year || v.date.startsWith(year)).at(-1);
const sortKey = (v) => (v.date === 'undated' ? '' : v.date);
const minutes = (x, v) => (v.recap ? 0 : (x.runtime ?? (x.series ? 24 : 100)) * (x.series ? v.episodes ?? 0 : 1));
const hoursOf = (pairs) => Math.round(pairs.reduce((sum, [x, v]) => sum + minutes(x, v), 0) / 60);
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const isType = (x, type) => type === 'all' || (type === 'anime' ? x.anime : type === 'series' ? x.series : !x.series);
const years = () => [...new Set(seen().flatMap((x) => x.views.map((v) => v.date.slice(0, 4))))].filter((y) => /^\d/.test(y)).sort().reverse();

function selection() {
  const q = fold(state.q);
  const list = seen().filter((x) =>
    isType(x, state.type) &&
    (!state.year || latest(x, state.year)) &&
    (!state.genre || x.genres.includes(state.genre)) &&
    (!q || x.search.includes(q)));
  const recent = (a, b) => {
    const [va, vb] = [latest(a, state.year), latest(b, state.year)];
    return sortKey(vb).localeCompare(sortKey(va)) || vb.order - va.order;
  };
  const orders = {
    recent,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    times: (a, b) => b.times - a.times || recent(a, b),
    newest: (a, b) => b.year - a.year || recent(a, b),
    oldest: (a, b) => a.year - b.year || recent(a, b),
    title: (a, b) => title(a).localeCompare(title(b), state.lang),
  };
  return list.sort(orders[state.sort]);
}

/* Shared pieces */

function tile(x, caption, badge = '') {
  const src = poster(x, 300);
  return `<a class="tile" href="#${x.id}">
    <span class="poster">${src ? `<img src="${esc(src)}" alt="" loading="lazy" width="300" height="450">` : `<span class="noposter">${esc(title(x))}</span>`}${badge}</span>
    <span class="name">${esc(title(x))}</span>
    <span class="meta">${caption}</span>
  </a>`;
}
const one = (n) => new Intl.NumberFormat(LOCALES[state.lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
const star = (r) => (r ? `<b class="imdb" aria-label="IMDb ${r}">★ ${one(r)}</b>` : '');
const grid = (tiles) => `<div class="grid">${tiles.join('')}</div>`;

/* Views */

function renderShell() {
  const s = t();
  document.documentElement.lang = state.lang;
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  const pairs = seen().flatMap((x) => x.views.map((v) => [x, v]));
  $('#tagline').textContent = s.tagline(count(seen().length, 'title'), count(hoursOf(pairs), 'hour'));
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === state.lang);
  const recent = seen().sort((a, b) => sortKey(latest(b)).localeCompare(sortKey(latest(a))) || latest(b).order - latest(a).order).slice(0, 14);
  $('#reel').innerHTML = recent.map((x) => `<a href="#${x.id}" aria-label="${esc(title(x))}"><img src="${esc(poster(x, 400) ?? '')}" alt="" width="200" height="300"></a>`).join('');
  $('#tabs').innerHTML = ['library', 'next', 'stats']
    .map((id) => `<a href="#${id}"${state.tab === id ? ' aria-current="page"' : ''}>${s[id]}</a>`).join('');
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.ratings}</p>
    <p><a href="${REPO}">${s.source}</a><a href="${REPO}/edit/main/data/log.txt">${s.edit}</a></p>`;
}

function select(name, label, options) {
  return `<label><span>${label}</span><select name="${name}">${options
    .map(([value, text]) => `<option value="${esc(value)}"${state[name] === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
}

function renderLibrary() {
  const s = t();
  const genres = [...new Set(seen().flatMap((x) => x.genres))].map((g) => [g, genreName(g, state.lang)]).sort((a, b) => a[1].localeCompare(b[1], state.lang));
  $('#main').innerHTML = `<form class="filters" id="filters">
      <input type="search" name="q" value="${esc(state.q)}" placeholder="${s.search}" aria-label="${s.search}" autocomplete="off" enterkeyhint="search">
      <div class="types" role="group">${['all', 'films', 'series', 'anime']
        .map((type) => `<button type="button" data-type="${type}" aria-pressed="${state.type === type}">${s[type]}</button>`).join('')}</div>
      <div class="selects">
        ${select('year', s.year, [['', s.anyYear], ...years().map((y) => [y, y])])}
        ${select('genre', s.genre, [['', s.anyGenre], ...genres])}
        ${select('sort', s.sort, Object.entries(s.sorts))}
      </div>
    </form>
    <div id="results" aria-live="polite"></div>`;
  renderResults();
}

function renderResults() {
  const s = t();
  const list = selection();
  if (!list.length) {
    $('#results').innerHTML = `<p class="empty">${s.nothing}</p><button type="button" class="button" data-clear>${s.clear}</button>`;
    return;
  }
  const badge = (x) => (x.favourite ? '<i class="fav" aria-hidden="true">♥</i>' : '') + (x.times > 1 ? `<i class="times">×${x.times}</i>` : '');
  const make = (x) => {
    const when = latest(x, state.year).date;
    const left = state.sort === 'newest' || state.sort === 'oldest' ? x.year : when.length === 10 ? (state.sort === 'recent' ? date(when, true) : when.slice(0, 4)) : when === 'undated' ? x.year : when;
    return tile(x, `<span>${left}</span>${star(x.rating)}`, badge(x));
  };
  let html = `<p class="total">${count(list.length, 'title')}</p>`;
  if (state.sort === 'recent') {
    const groups = new Map();
    for (const x of list) {
      const d = latest(x, state.year).date;
      const key = d === 'undated' ? s.undated : month(d);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
    for (const [key, items] of groups) html += `<section><h2 class="when">${key} <small>${items.length}</small></h2>${grid(items.map(make))}</section>`;
  } else html += grid(list.map(make));
  $('#results').innerHTML = html;
}

function renderNext() {
  const s = t();
  const out = [];
  const soon = [];
  for (const x of seen()) {
    const ready = (x.fresh ?? []).filter((f) => f.left);
    const later = (x.fresh ?? []).find((f) => f.soon);
    if (ready.length) out.push([x, ready]);
    if (later) soon.push([x, later]);
  }
  out.sort((a, b) => b[1].at(-1).date.localeCompare(a[1].at(-1).date));
  soon.sort((a, b) => a[1].soon.localeCompare(b[1].soon));
  const today = new Date().toISOString().slice(0, 10);
  const sequels = data.sequels.filter((x) => x.released && x.released <= today).sort((a, b) => b.released.localeCompare(a.released));
  const coming = data.sequels.filter((x) => x.released > today).sort((a, b) => a.released.localeCompare(b.released));
  const plans = data.titles.filter((x) => x.planned);
  const block = (head, hint, tiles) => (tiles.length ? `<section class="block"><h2>${head}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}${grid(tiles)}</section>` : '');

  $('#main').innerHTML = [
    block(s.out, s.outHint, out.map(([x, f]) => {
      const label = f.length > 1 ? `${s.seasons} ${ranges(f.map((i) => i.season))}` : s.newEpisodes(f[0].season, count(f[0].left, 'episode'));
      return tile(x, `<span class="hot">${label}</span>`);
    })),
    block(s.soon, '', [
      ...soon.map(([x, f]) => tile(x, `<span class="hot">${s.premieres(f.season, date(f.soon))}</span>`)),
      ...coming.map((x) => tile(x, `<span class="hot">${date(x.released)}</span>`)),
    ]),
    block(s.sequels, '', sequels.map((x) => tile(x, `<span>${x.year}. ${s.after}: ${esc(title(byId.get(x.after)))}</span>`))),
    block(s.planned, '', plans.map((x) => tile(x, `<span>${x.planned.length ? `${x.planned.length > 1 ? s.seasons : s.season} ${ranges(x.planned)}` : x.year}</span>${star(x.rating)}`))),
  ].join('') || `<p class="empty">${s.empty}</p>`;
}

/* Stats */

function bars(rows, { selectable } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.films + r.series));
  return `<div class="bars" style="--n:${rows.length}">${rows.map((r) => {
    const total = r.films + r.series;
    const tip = `${r.full ?? r.label}: ${t().films} ${r.films}, ${t().series} ${r.series}`;
    const inner = `<b>${total || ''}</b><span class="stack" style="height:calc((100% - 54px) * ${total / max})">${r.series ? `<i class="s" style="flex:${r.series}"></i>` : ''}${r.films ? `<i class="f" style="flex:${r.films}"></i>` : ''}</span><em>${r.label}</em>`;
    return selectable
      ? `<button type="button" class="bar" data-stats-year="${r.key}" aria-pressed="${state.statsYear === r.key}" title="${tip}" aria-label="${tip}">${inner}</button>`
      : `<div class="bar" title="${tip}">${inner}</div>`;
  }).join('')}</div>`;
}
const legend = () => `<p class="legend"><span><i class="f"></i>${t().films}</span><span><i class="s"></i>${t().series}</span></p>`;
const split = (pairs) => {
  const unique = new Set(pairs.map(([x]) => x));
  const series = [...unique].filter((x) => x.series).length;
  return { films: unique.size - series, series };
};
const rows = (items) => {
  const max = Math.max(1, ...items.map((i) => i[1]));
  return `<ol class="rows">${items.map(([name, n, href, text]) =>
    `<li>${href ? `<a href="${href}">${esc(name)}</a>` : `<span>${esc(name)}</span>`}<b>${text ?? num(n)}</b><i style="width:${(n / max) * 100}%"></i></li>`).join('')}</ol>`;
};

function renderStats() {
  const s = t();
  const all = seen().flatMap((x) => x.views.map((v) => [x, v]));
  const year = state.statsYear;
  const pairs = year ? all.filter(([, v]) => v.date.startsWith(year)) : all;
  const unique = [...new Set(pairs.map(([x]) => x))];
  const rated = unique.filter((x) => x.rating);
  const tally = (pick) => {
    const m = new Map();
    for (const x of unique) for (const k of [pick(x)].flat()) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m];
  };
  const days = new Map();
  for (const [, v] of pairs) if (v.date.length === 10) days.set(v.date, (days.get(v.date) ?? 0) + 1);
  const firstView = (x, v) => x.views[0] === v;
  const repeats = pairs.filter(([x, v]) => (x.series ? v.seasons?.some((n) => x.views.some((o) => o.order < v.order && o.seasons?.includes(n))) : !firstView(x, v))).length;
  const average = rated.length ? rated.reduce((a, x) => a + x.rating, 0) / rated.length : 0;

  const yearRows = years().reverse().map((y) => ({ key: y, label: y, ...split(all.filter(([, v]) => v.date.startsWith(y))) }));
  let months = '';
  if (year) {
    const dated = pairs.filter(([, v]) => v.date.length === 10);
    const monthRows = Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      const d = new Date(Number(year), i, 15);
      return {
        label: new Intl.DateTimeFormat(LOCALES[state.lang], { month: 'narrow' }).format(d),
        full: new Intl.DateTimeFormat(LOCALES[state.lang], { month: 'long' }).format(d),
        ...split(dated.filter(([, v]) => v.date.startsWith(key))),
      };
    });
    months = `<section class="block"><h2>${s.perMonth}</h2>${dated.length
      ? `${year === '2022' ? `<p class="hint">${s.partMonths}</p>` : ''}${bars(monthRows)}${legend()}`
      : `<p class="hint">${s.noMonths}</p>`}</section>`;
  }
  const facts = [
    [num(unique.length), s.titles], [num(hoursOf(pairs)), s.hours], [num(repeats), s.rewatches],
    [one(average), s.averageImdb],
  ];
  const busiest = [...days].sort((a, b) => b[1] - a[1])[0];
  if (year && busiest?.[1] > 1) facts.push([date(busiest[0], true), `${s.busiest} (${busiest[1]})`]);

  const series = unique.filter((x) => x.series).map((x) => [x, hoursOf(pairs.filter(([y]) => y === x))]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const repeated = unique.map((x) => [x, year ? pairs.filter(([y]) => y === x).length : x.times]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const best = [...rated].sort((a, b) => b.rating - a.rating).slice(0, 8);
  const decades = tally((x) => Math.floor(x.year / 10) * 10).sort((a, b) => b[0] - a[0]);
  const list = (head, items) => (items.length ? `<section><h2>${head}</h2>${rows(items)}</section>` : '');

  $('#main').innerHTML = `
    <section class="block"><h2>${s.perYear}</h2><p class="hint">${s.perYearHint}</p>${bars(yearRows, { selectable: true })}${legend()}
      <details><summary>${s.table}</summary><table><tr><th>${s.year}</th><th>${s.films}</th><th>${s.series}</th></tr>${yearRows.map((r) => `<tr><td>${r.label}</td><td>${r.films}</td><td>${r.series}</td></tr>`).join('')}</table></details>
    </section>
    <div class="scope"><h2 class="big">${year || s.allTime}</h2>${year ? `<button type="button" class="button" data-stats-year="">${s.allTime}</button>` : ''}</div>
    <dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl>
    ${months}
    <div class="columns">
      ${list(s.genres, tally((x) => x.genres).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([g, n]) => [genreName(g, state.lang), n]))}
      ${list(s.longest, series.map(([x, h]) => [title(x), h, `#${x.id}`, count(h, 'hour')]))}
      ${list(s.most, repeated.map(([x, n]) => [title(x), n, `#${x.id}`, `×${n}`]))}
      ${list(s.best, best.map((x) => [title(x), x.rating, `#${x.id}`, one(x.rating)]))}
      ${list(s.decades, decades.map(([d, n]) => [state.lang === 'uk' ? `${d}-ті` : `${d}s`, n]))}
    </div>`;
}

/* Title card */

// Seasons logged one after another under the same year read better as one line.
function history(views) {
  const out = [];
  for (const v of views) {
    const last = out.at(-1);
    const plain = (w) => w?.seasons && !w.cut && !w.upTo && !w.note && !w.recap;
    if (plain(v) && plain(last) && v.date === last.date && !v.seasons.some((n) => last.seasons.includes(n))) {
      out[out.length - 1] = { ...last, seasons: [...last.seasons, ...v.seasons] };
    } else out.push(v);
  }
  return out.reverse();
}

function renderCard(x) {
  const s = t();
  const facts = [x.year, ...(x.genres ?? []).slice(0, 3).map((g) => genreName(g, state.lang))].join(', ');
  const fresh = (x.fresh ?? []).map((f) => (f.soon ? s.premieres(f.season, date(f.soon)) : s.newEpisodes(f.season, count(f.left, 'episode'))));
  const other = otherTitle(x);
  $('#card').innerHTML = `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${x.poster ? `<img src="${esc(poster(x, 600))}" alt="" width="300" height="450">` : ''}
    <div class="head">
      <h2>${esc(title(x))}</h2>
      ${other && other !== title(x) ? `<p class="other">${esc(other)}</p>` : ''}
      <p class="other">${esc(facts)}</p>
      <p class="scores">${star(x.rating)}${x.myRating !== undefined ? `<span>${s.myRating}: ${x.myRating}/10</span>` : ''}${x.favourite ? `<span>♥ ${s.favourite}</span>` : ''}</p>
    </div>
    <div class="info">
      ${fresh.length ? `<p class="hot">${fresh.join('<br>')}</p>` : ''}
      ${x.views?.length ? `<h3>${s.watched}${x.times > 1 ? ` ${count(x.times, 'time')}` : ''}</h3><ul>${history(x.views)
        .map((v) => `<li><b>${date(v.date)}</b> ${seasonText(v)}${v.note ? `<q>${esc(v.note[state.lang])}</q>` : ''}</li>`).join('')}</ul>` : ''}
      ${x.unsure ? `<p class="hint">${s.unsure}</p>` : ''}
      <a class="button solid" href="https://www.imdb.com/title/${x.id}/" target="_blank" rel="noopener">${s.onImdb}</a>
    </div>`;
}

/* Routing and events */

const VIEWS = { library: renderLibrary, next: renderNext, stats: renderStats };

function route() {
  const hash = location.hash.slice(1);
  const card = $('#card');
  const x = byId.get(hash);
  if (x) {
    renderCard(x);
    if (!card.open) card.showModal();
    card.scrollTop = 0;
    return;
  }
  if (card.open) card.close();
  const tab = VIEWS[hash] ? hash : 'library';
  if (tab !== state.tab) {
    state.tab = tab;
    renderTab();
    const top = $('.hero').offsetHeight;
    if (scrollY > top) scrollTo({ top, behavior: 'instant' });
  }
}

function renderTab() {
  renderShell();
  VIEWS[state.tab]();
}

$('#card').addEventListener('close', () => {
  if (byId.has(location.hash.slice(1))) history.replaceState(null, '', `#${state.tab}`);
});
$('#card').addEventListener('click', (e) => e.target === e.currentTarget && e.currentTarget.close());

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.lang) {
    state.lang = b.dataset.lang;
    try { localStorage.setItem('lang', state.lang); } catch { /* not critical */ }
    renderTab();
  } else if (b.dataset.type) {
    state.type = b.dataset.type;
    for (const el of document.querySelectorAll('[data-type]')) el.setAttribute('aria-pressed', el === b);
    renderResults();
  } else if ('clear' in b.dataset) {
    Object.assign(state, FILTERS);
    renderLibrary();
  } else if ('statsYear' in b.dataset) {
    const y = scrollY;
    state.statsYear = state.statsYear === b.dataset.statsYear ? '' : b.dataset.statsYear;
    renderStats();
    scrollTo({ top: y, behavior: 'instant' });
  }
});
document.addEventListener('input', (e) => {
  if (!e.target.closest('#filters')) return;
  state[e.target.name] = e.target.value;
  renderResults();
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'filters') return;
  e.preventDefault();
  document.activeElement.blur();
});
addEventListener('hashchange', route);

try {
  const res = await fetch('data/library.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  data = await res.json();
  byId = new Map([...data.sequels, ...data.titles].map((x) => [x.id, x]));
  for (const x of data.titles) {
    x.views.sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.order - b.order);
    x.search = fold(`${x.en} ${x.uk ?? ''} ${x.year}`);
  }
  if (VIEWS[location.hash.slice(1)]) state.tab = location.hash.slice(1);
  renderTab();
  route();
} catch (err) {
  console.error(err);
  $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
}
