import { STRINGS, genreName } from './i18n.js';
import { $, LOCALES, esc, fold, load, on, renderSections, savedLang, saveLang, moreProjects } from './common.js';


const FILTERS = { q: '', type: 'all', year: '', genre: '', sort: 'recent', months: false };
const REC_FILTERS = { recQ: '', recType: 'all', recGenre: '', recActor: '', recFrom: '', recTo: '', recStudio: '' };
const state = { lang: savedLang(), tab: 'library', statsYear: '', ...FILTERS, ...REC_FILTERS };
let data;
let byId;

/* Formatting */

const t = () => STRINGS[state.lang];
const num = (n) => new Intl.NumberFormat(LOCALES[state.lang]).format(n);
const count = (n, unit) => {
  const forms = t().units[unit];
  return `${num(n)} ${forms[new Intl.PluralRules(LOCALES[state.lang]).select(n)] ?? forms.other}`;
};
const countTitles = (list) => {
  const series = list.filter((x) => x.series).length;
  const films = list.length - series;
  return [films && count(films, 'film'), series && count(series, 'series')].filter(Boolean).join(', ');
};
const title = (x) => (state.lang === 'uk' && x.uk) || x.en;
const otherTitle = (x) => (state.lang === 'uk' ? x.en : x.uk);
const parseDay = (d) => new Date(`${d}T12:00:00`);
function date(d, short) {
  if (d === 'undated') return t().undated;
  if (d.length === 4) return d;
  return noSuffix(new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: short ? 'short' : 'long', year: short ? undefined : 'numeric' }).format(parseDay(d)));
}
const dayYear = (d) => noSuffix(new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'short', year: 'numeric' }).format(parseDay(d)));
const noSuffix = (s) => s.replace(/ р\.$/, '');
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const month = (d) => (d.length === 4 ? d : capital(noSuffix(new Intl.DateTimeFormat(LOCALES[state.lang], { month: 'long', year: 'numeric' }).format(parseDay(d)))));
const poster = (x, width) => x.poster?.replace(/\._V1_.*$/, `._V1_QL75_UX${width}_.jpg`);

// Full length: "2 год 28 хв" for a film, "132 год" for a series.
function length(x, episodes = x.total?.episodes ?? 0) {
  const total = (x.runtime ?? 0) * (x.series ? episodes : 1);
  if (!total) return '';
  const [h, m] = (x.series && total >= 60) ? [Math.round(total / 60), 0] : [Math.floor(total / 60), total % 60];
  return [h && `${num(h)} ${t().h}`, m && `${m} ${t().min}`].filter(Boolean).join(' ');
}
const size = (x) => [x.series ? x.total && count(x.total.seasons, 'season') : '', length(x)].filter(Boolean).join(', ');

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
const runtime = (x) => x.runtime ?? (x.series ? 24 : 100);
const minutes = (x, v) => runtime(x) * (v.first ?? 0);
const hoursOf = (pairs) => Math.round(pairs.reduce((sum, [x, v]) => sum + minutes(x, v), 0) / 60);
const typeOf = (x) => (x.anime ? 'anime' : x.genres.includes('Animation') ? 'cartoons' : x.series ? 'series' : 'films');
const isType = (x, type) => type === 'all' || typeOf(x) === type;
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
  renderSections('films', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  const pairs = seen().flatMap((x) => x.views.map((v) => [x, v]));
  $('#tagline').textContent = `${countTitles(seen())}, ${count(hoursOf(pairs), 'hour')}`;
  const recent = seen().sort((a, b) => sortKey(latest(b)).localeCompare(sortKey(latest(a))) || latest(b).order - latest(a).order).slice(0, 14);
  $('#reel').innerHTML = recent.map((x) => `<a href="#${x.id}" aria-label="${esc(title(x))}"><img src="${esc(poster(x, 400) ?? '')}" alt="" width="200" height="300"></a>`).join('');
  $('#tabs').innerHTML = ['library', 'top', 'next', 'recommendations', 'stats']
    .map((id) => `<a href="#${id}"${state.tab === id ? ' aria-current="page"' : ''}>${s[id]}</a>`).join('');
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.ratings}</p>${moreProjects(state.lang)}`;
}

function select(name, label, options) {
  return `<label><span>${label}</span><select name="${name}">${options
    .map(([value, text]) => `<option value="${esc(value)}"${state[name] === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
}

function renderLibrary() {
  const s = t();
  const genres = [...new Set(seen().flatMap((x) => x.genres))].map((g) => [g, genreName(g, state.lang)]).sort((a, b) => a[1].localeCompare(b[1], state.lang));
  $('#main').innerHTML = `<form class="filters" id="filters">
      <div class="types" role="group">${['all', 'films', 'series', 'cartoons', 'anime']
        .map((type) => `<button type="button" data-type="${type}" aria-pressed="${state.type === type}">${s[type]}</button>`).join('')}</div>
      <div class="selects">
        <label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label>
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
    const left = state.sort === 'newest' || state.sort === 'oldest' ? x.year : when.length === 10 ? (state.sort !== 'recent' ? when.slice(0, 4) : state.months ? date(when, true) : dayYear(when)) : when === 'undated' ? x.year : when;
    return tile(x, `<span>${left}</span>${star(x.rating)}<span class="size">${size(x)}</span>`, badge(x));
  };
  let html = `<div class="total"><span>${countTitles(list)}</span>${state.sort === 'recent' ? `<button type="button" class="check" data-months aria-pressed="${state.months}">${s.byMonth}</button>` : ''}</div>`;
  if (state.sort === 'recent' && state.months) {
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

// A personal score: marks, own ratings and rewatches weigh most, the IMDb rating only settles the rest.
function favourites() {
  return seen().filter((x) => (x.myRating ?? 10) >= 6).map((x) => {
    const seasons = new Set(x.views.flatMap((v) => v.seasons ?? []));
    const finished = x.series && x.total?.seasons > 2 && seasons.size >= x.total.seasons && !x.fresh?.some((f) => f.left);
    const score = (x.favourite ? 4 : 0) + Math.max(0, (x.myRating ?? 0) - 7) * 1.5 + Math.min(x.times - 1, 3) * 2.5 + (finished ? 1.5 : 0) + ((x.rating ?? 6) - 7);
    return { x, score, finished };
  }).sort((a, b) => b.score - a.score || (b.x.rating ?? 0) - (a.x.rating ?? 0)).slice(0, 100);
}

function renderTop() {
  const s = t();
  $('#main').innerHTML = `<section class="block"><h2>${s.top}</h2><p class="hint">${s.topHint}</p>
    <div class="grid ranked">${favourites().map(({ x, finished }, i) => {
      const why = [x.favourite && `♥ ${s.marked}`, x.times > 1 && count(x.times, 'time'), finished && s.finished(count(x.total.seasons, 'season'))].filter(Boolean);
      return tile(x, `<span>${why.join(', ') || x.year}</span>${star(x.rating)}`, `<i class="rank">${i + 1}</i>`);
    }).join('')}</div></section>`;
}

// The library is rebuilt once a week, so episodes released since then are counted here.
function catchUp(f, today) {
  const aired = (f.ahead ?? []).filter((d) => d <= today);
  if (!aired.length) return f;
  const ahead = f.ahead.slice(aired.length);
  return { ...f, soon: undefined, left: (f.left ?? 0) + aired.length, date: aired.at(-1), ahead: ahead.length ? ahead : undefined };
}
const waiting = (f) => (f.ahead?.length ?? 0) + (f.undated ?? 0);
// A new season with a single known episode is most likely not fully listed yet.
const unlisted = (f) => f.total === 1 && Date.now() - parseDay(f.date) < 30 * 864e5;
const airing = (f) => f.left > 0 && (waiting(f) > 0 || unlisted(f));
const progress = (f) => (f.total === 1 ? count(f.left, 'episode') : t().outOf(f.total - waiting(f), f.total));
const finale = (f) => (f.undated ? null : f.ahead?.at(-1));

// The last line of a tile: is it time to watch, or is it better to wait?
function release(x, f) {
  const s = t();
  if (!airing(f)) return x.ended ? s.ended : s.complete;
  return finale(f) ? s.finale(date(finale(f), true)) : s.noFinale;
}

// Time needed for the episodes that are out and not watched yet.
const lengthLeft = (x, fresh = []) => length(x, fresh.reduce((sum, f) => sum + (f.left ?? 0), 0));
const timeLine = (text) => (text ? `<span class="size">${text}</span>` : '');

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
  const byRating = (a, b) => (b.rating ?? b.expected ?? 0) - (a.rating ?? a.expected ?? 0);
  out.sort((a, b) => byRating(a[0], b[0]));
  const today = new Date().toISOString().slice(0, 10);
  const sequels = data.sequels.filter((x) => x.released && x.released <= today).sort(byRating);
  const coming = data.sequels.filter((x) => x.released > today);
  const plans = data.titles.filter((x) => x.planned).sort(byRating);
  const block = (head, hint, tiles) => (tiles.length ? `<section class="block"><h2>${head}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}${grid(tiles)}</section>` : '');

  const complete = out.filter(([, f]) => !airing(f.at(-1)));
  const season = ([x, f]) => {
    const label = f.length > 1 ? `${s.seasons} ${ranges(f.map((i) => i.season))}` : s.newEpisodes(f[0].season, count(f[0].left, 'episode'));
    return tile(x, `<span class="hot">${label}</span>${star(x.rating)}${timeLine(lengthLeft(x, f))}`);
  };

  $('#main').innerHTML = [
    block(s.over, s.overHint, complete.filter(([x]) => x.ended).map(season)),
    block(s.out, s.outHint, complete.filter(([x]) => !x.ended).map(season)),
    block(s.airing, s.airingHint, out.filter(([, f]) => airing(f.at(-1)))
      .map(([x, f]) => {
        const last = f.at(-1);
        return tile(x, `<span class="hot">${s.newEpisodes(last.season, progress(last))}</span><span>${release(x, last)}</span>${star(x.rating)}${timeLine(lengthLeft(x, [last]))}`);
      })),
    block(s.soon, '', [
      ...soon.map(([x, f]) => [f.soon, x, s.premieres(f.season, date(f.soon)), f.total > 1 ? length(x, f.total) : '']),
      ...coming.map((x) => [x.released, x, date(x.released), length(x)]),
    ].sort((a, b) => byRating(a[1], b[1]) || a[0].localeCompare(b[0])).map(([, x, label, time]) => tile(x, `<span class="hot">${label}</span>${star(x.rating)}${timeLine(time)}`))),
    block(s.sequels, '', sequels.map((x) => tile(x, `<span>${x.year}. ${s.after}: ${esc(title(byId.get(x.after)))}</span>${star(x.rating)}${timeLine(length(x))}`))),
    block(s.planned, '', plans.map((x) => tile(x, `<span>${x.planned.length ? `${x.planned.length > 1 ? s.seasons : s.season} ${ranges(x.planned)}` : x.year}</span>${x.fresh?.some((f) => f.left) ? `<span>${release(x, x.fresh.findLast((f) => f.left))}</span>` : ''}${star(x.rating)}${timeLine(lengthLeft(x, x.fresh?.filter((f) => x.planned.includes(f.season))))}`))),
  ].join('') || `<p class="empty">${s.empty}</p>`;
}

/* Recommendations: tick titles and copy them as text */

const picks = new Set();
function loadPicks() {
  try {
    for (const id of JSON.parse(localStorage.getItem('picks')) ?? []) if (data.recommendations.some((x) => x.id === id)) picks.add(id);
  } catch { /* storage can be unavailable */ }
}
function savePicks() {
  try { localStorage.setItem('picks', JSON.stringify([...picks])); } catch { /* not critical */ }
}
const names = (x) => [...new Set([x.en, x.uk, x.ru].filter(Boolean))];
const pickedText = () => data.recommendations.filter((x) => picks.has(x.id)).map((x) => `${names(x).join(' / ')} (${x.year}) ${x.id}`).join('\n');

// The long list from data/top.json loads after the page, the hand-picked one comes with the library.
function addTop(top) {
  for (const x of data.recommendations) {
    x.actors = top.cast[x.id];
    if (x.genres.includes('Animation')) x.studio = top.studios?.[x.id];
  }
  const known = new Set([...data.titles, ...data.recommendations].map((x) => x.id));
  for (const x of top.titles) {
    if (known.has(x.id)) continue;
    x.poster = `https://images.metahub.space/poster/small/${x.id}/img`;
    data.recommendations.push(x);
  }
  data.actors = top.actors;
  prepareRecommendations();
}
function prepareRecommendations() {
  data.recommendations.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  for (const x of data.recommendations) {
    x.search = fold(`${names(x).join(' ')} ${x.year}`);
    byId.set(x.id, { ...byId.get(x.id), ...x });
  }
  loadPicks();
}

const PAGE = 24;
const shown = new Map();
function renderRecommendations() {
  const s = t();
  const list = data.recommendations;
  if (!list.length) {
    $('#main').innerHTML = `<p class="empty">${s.noRecommendations}</p>`;
    return;
  }
  const byName = (a, b) => a[1].localeCompare(b[1], state.lang);
  const genres = [...new Set(list.flatMap((x) => x.genres))].map((g) => [g, genreName(g, state.lang)]).sort(byName);
  const released = [...new Set(list.map((x) => x.year))].sort((a, b) => b - a).map((y) => [String(y), y]);
  const studios = [...new Set(list.map((x) => x.studio).filter(Boolean))].sort().map((name) => [name, `${name} (${list.filter((x) => x.studio === name).length})`]);
  const actors = (data.actors ?? []).map((a, i) => [String(i), a[state.lang], list.filter((x) => x.actors?.includes(i)).length])
    .filter((a) => a[2]).sort(byName).map(([i, name, n]) => [i, `${name} (${n})`]);
  $('#main').innerHTML = `<p class="hint picks-hint">${s.recommendationsHint}</p>
    <form class="filters" id="filters">
      <div class="types" role="group">${['all', 'films', 'series', 'cartoons', 'anime']
        .map((type) => `<button type="button" data-type="${type}" aria-pressed="${state.recType === type}">${s[type]}</button>`).join('')}</div>
      <div class="selects">
        <label><span>${s.search}</span><input type="search" name="recQ" value="${esc(state.recQ)}" autocomplete="off" enterkeyhint="search"></label>
        ${select('recGenre', s.genre, [['', s.anyGenre], ...genres])}
        ${select('recFrom', s.from, [['', s.anyRelease], ...released])}
        ${select('recTo', s.to, [['', s.anyRelease], ...released])}
        ${select('recStudio', s.studio, [['', s.anyStudio], ...studios])}
        ${select('recActor', s.actor, [['', s.anyActor], ...actors])}
      </div>
    </form>
    <div id="results"></div><div class="picked" id="picked"></div>`;
  renderRecommended();
  renderPicked();
}

function renderRecommended() {
  const s = t();
  const q = fold(state.recQ);
  const list = data.recommendations.filter((x) =>
    isType(x, state.recType) &&
    (!state.recGenre || x.genres.includes(state.recGenre)) &&
    (!state.recFrom || x.year >= Number(state.recFrom)) &&
    (!state.recTo || x.year <= Number(state.recTo)) &&
    (!state.recStudio || x.studio === state.recStudio) &&
    (!state.recActor || x.actors?.includes(Number(state.recActor))) &&
    (!q || x.search.includes(q)));
  const make = (x) => `<div class="pick">${tile(x, `<span>${x.year}</span>${star(x.rating)}${timeLine(size(x))}
    <span class="size">${names(x).filter((n) => n !== title(x)).map(esc).join('<br>')}</span>${x.why ? `<span class="size why">${esc(x.why[state.lang])}</span>` : ''}`)}
    <button type="button" class="tick" data-pick="${x.id}" aria-pressed="${picks.has(x.id)}" aria-label="${esc(s.pick(title(x)))}"></button></div>`;
  $('#results').innerHTML = ['films', 'series', 'cartoons', 'anime'].map((key) => {
    const items = list.filter((x) => typeOf(x) === key);
    if (!items.length) return '';
    const limit = shown.get(key) ?? PAGE;
    return `<section class="block"><h2>${s[key]} <small>${num(items.length)}</small></h2><div class="grid picks">${items.slice(0, limit).map(make).join('')}</div>
      ${items.length > limit ? `<button type="button" class="button more" data-more="${key}">${s.more}</button>` : ''}</section>`;
  }).join('') || `<p class="empty">${s.nothing}</p><button type="button" class="button" data-clear>${s.clear}</button>`;
}

function renderPicked() {
  const s = t();
  const bar = $('#picked');
  if (!bar) return;
  bar.hidden = !picks.size;
  bar.innerHTML = `<span role="status">${s.picked}: ${picks.size}</span><button type="button" class="button" data-unpick>${s.unpick}</button><button type="button" class="button solid" data-copy>${s.copy}</button>`;
}

async function copyPicks(button) {
  let done = true;
  // The older command runs the copy listener below, for browsers without the clipboard API.
  try { await navigator.clipboard.writeText(pickedText()); } catch { done = document.execCommand('copy'); }
  button.textContent = done ? t().copied : t().copyFailed;
}

/* Stats */

function bars(rows, { selectable } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.films + r.series));
  return `<div class="bars" style="--n:${rows.length}">${rows.map((r) => {
    const total = r.films + r.series;
    const tip = `${r.full ?? r.label}: ${count(total, 'hour')}. ${t().films}: ${num(r.films)}, ${t().series}: ${num(r.series)}`;
    const inner = `<b>${total ? num(total) : ''}</b><span class="stack" style="height:calc((100% - 54px) * ${total / max})">${r.series ? `<i class="s" style="flex:${r.series}"></i>` : ''}${r.films ? `<i class="f" style="flex:${r.films}"></i>` : ''}</span><em>${r.label}</em>`;
    return selectable
      ? `<button type="button" class="bar" data-stats-year="${r.key}" aria-pressed="${state.statsYear === r.key}" title="${tip}" aria-label="${tip}">${inner}</button>`
      : `<div class="bar" title="${tip}">${inner}</div>`;
  }).join('')}</div>`;
}
const legend = () => `<p class="legend"><span><i class="f"></i>${t().films}</span><span><i class="s"></i>${t().series}</span></p>`;
const split = (pairs) => ({ films: hoursOf(pairs.filter(([x]) => !x.series)), series: hoursOf(pairs.filter(([x]) => x.series)) });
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
      ? `<p class="hint">${s.monthHint}${year === '2022' ? ` ${s.partMonths}` : ''}</p>${bars(monthRows)}${legend()}`
      : `<p class="hint">${s.noMonths}</p>`}</section>`;
  }
  const time = split(pairs);
  const hours = time.films + time.series;
  const films = unique.filter((x) => !x.series).length;
  const facts = [[num(films), s.films], [num(unique.length - films), s.series], [one(average), s.averageImdb], [num(repeats), s.rewatches]];

  const series = unique.filter((x) => x.series).map((x) => [x, hoursOf(pairs.filter(([y]) => y === x))]).sort((a, b) => b[1] - a[1]).filter(([, h]) => h).slice(0, 8);
  const repeated = unique.map((x) => [x, year ? pairs.filter(([y]) => y === x).length : x.times]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const best = [...rated].sort((a, b) => b.rating - a.rating).slice(0, 8);
  const decades = tally((x) => Math.floor(x.year / 10) * 10).sort((a, b) => b[0] - a[0]);
  const list = (head, items) => (items.length ? `<section><h2>${head}</h2>${rows(items)}</section>` : '');

  const share = hours ? (time.films / hours) * 100 : 0;
  $('#main').innerHTML = `
    <section class="sum">
      <div class="scope"><h2>${year || s.allTime}</h2>${year ? `<button type="button" class="button" data-stats-year="">${s.allTime}</button>` : ''}</div>
      <p class="huge">${count(hours, 'hour')}</p>
      <p class="hint">${s.around(count(Math.max(1, Math.round(hours / 24)), 'day'))}</p>
      <div class="share" aria-hidden="true"><i class="f" style="flex:${share}"></i><i class="s" style="flex:${100 - share}"></i></div>
      <p class="legend wide"><span><i class="f"></i><b>${num(time.films)} ${s.h}</b> ${s.filmTime}</span><span><i class="s"></i><b>${num(time.series)} ${s.h}</b> ${s.seriesTime}</span></p>
      <dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl>
    </section>
    <section class="block"><h2>${s.perYear}</h2><p class="hint">${s.perYearHint}</p>${bars(yearRows, { selectable: true })}${legend()}
      <details><summary>${s.table}</summary><table><tr><th>${s.year}</th><th>${s.films}, ${s.h}</th><th>${s.series}, ${s.h}</th></tr>${yearRows.map((r) => `<tr><td>${r.label}</td><td>${num(r.films)}</td><td>${num(r.series)}</td></tr>`).join('')}</table></details>
    </section>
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
function viewings(views) {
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
  const fresh = (x.fresh ?? []).map((f) => {
    const end = finale(f);
    if (f.soon) return s.premieres(f.season, date(f.soon)) + (f.total > 1 && end ? `, ${end === f.soon ? s.atOnce(count(f.total, 'part')) : s.finale(date(end))}` : '');
    if (!airing(f)) return s.newEpisodes(f.season, count(f.left, 'episode'));
    return `${s.newEpisodes(f.season, progress(f))}, ${[f.ahead?.length > 1 && s.nextOn(date(f.ahead[0])), end ? s.finale(date(end)) : s.noFinale].filter(Boolean).join(', ')}`;
  });
  const ready = x.fresh?.findLast((f) => f.left);
  if (ready && !airing(ready)) fresh.push(x.ended ? s.ended : s.complete);
  const others = x.ru ? names(x).filter((n) => n !== title(x)) : [otherTitle(x)].filter((n) => n && n !== title(x));
  $('#card').innerHTML = `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    ${x.poster ? `<img src="${esc(poster(x, 600))}" alt="" width="300" height="450">` : ''}
    <div class="head">
      <h2>${esc(title(x))}</h2>
      ${others.map((n) => `<p class="other">${esc(n)}</p>`).join('')}
      <p class="other">${esc(facts)}</p>
      ${x.genres ? `<p class="other">${x.series && x.total ? `${count(x.total.seasons, 'season')}, ${count(x.total.episodes, 'part')}, ${length(x)}` : length(x)}</p>` : ''}
      <p class="scores">${star(x.rating)}${x.myRating !== undefined ? `<span>${s.myRating}: ${x.myRating}/10</span>` : ''}${x.favourite ? `<span>♥ ${s.favourite}</span>` : ''}</p>
    </div>
    <div class="info">
      ${x.why ? `<p class="hot">${esc(x.why[state.lang])}</p><br>` : ''}
      ${fresh.length ? `<p class="hot">${fresh.join('<br>')}</p>` : ''}
      ${x.views?.length ? `<h3>${s.watched}${x.times > 1 ? ` ${count(x.times, 'time')}` : ''}</h3><ul>${viewings(x.views)
        .map((v) => `<li><b>${date(v.date)}</b> ${seasonText(v)}${v.note ? `<q>${esc(v.note[state.lang])}</q>` : ''}</li>`).join('')}</ul>` : ''}
      ${x.unsure ? `<p class="hint">${s.unsure}</p>` : ''}
      <a class="button solid" href="https://www.imdb.com/title/${x.id}/" target="_blank" rel="noopener">${s.onImdb}</a>
    </div>`;
}

/* Routing and events */

const VIEWS = { library: renderLibrary, top: renderTop, next: renderNext, stats: renderStats, recommendations: renderRecommendations };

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

export async function start() {
  state.lang = savedLang();
  on('close', () => {
    if (byId.has(location.hash.slice(1))) history.replaceState(null, '', `#${state.tab}`);
  }, $('#card'));
  on('click', (e) => e.target === e.currentTarget && e.currentTarget.close(), $('#card'));

  on('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lang) {
      state.lang = b.dataset.lang;
      saveLang(state.lang);
      renderTab();
    } else if (b.dataset.type) {
      const rec = state.tab === 'recommendations';
      state[rec ? 'recType' : 'type'] = b.dataset.type;
      for (const el of document.querySelectorAll('[data-type]')) el.setAttribute('aria-pressed', el === b);
      if (rec) shown.clear();
      (rec ? renderRecommended : renderResults)();
    } else if (b.dataset.more) {
      const y = scrollY;
      shown.set(b.dataset.more, (shown.get(b.dataset.more) ?? PAGE) + PAGE * 2);
      renderRecommended();
      scrollTo({ top: y, behavior: 'instant' });
    } else if (b.dataset.pick) {
      if (!picks.delete(b.dataset.pick)) picks.add(b.dataset.pick);
      b.setAttribute('aria-pressed', picks.has(b.dataset.pick));
      savePicks();
      renderPicked();
    } else if ('unpick' in b.dataset) {
      picks.clear();
      for (const el of document.querySelectorAll('[data-pick]')) el.setAttribute('aria-pressed', false);
      savePicks();
      renderPicked();
    } else if ('copy' in b.dataset) {
      copyPicks(b);
    } else if ('months' in b.dataset) {
      state.months = !state.months;
      renderResults();
    } else if ('clear' in b.dataset) {
      const rec = state.tab === 'recommendations';
      Object.assign(state, rec ? REC_FILTERS : FILTERS);
      (rec ? renderRecommendations : renderLibrary)();
    } else if ('statsYear' in b.dataset) {
      const y = scrollY;
      state.statsYear = state.statsYear === b.dataset.statsYear ? '' : b.dataset.statsYear;
      renderStats();
      scrollTo({ top: y, behavior: 'instant' });
    }
  });
  // Ctrl+C copies the ticked titles unless some text is selected.
  on('copy', (e) => {
    if (state.tab !== 'recommendations' || !picks.size || String(getSelection())) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', pickedText());
  });
  on('input', (e) => {
    if (!e.target.closest('#filters')) return;
    state[e.target.name] = e.target.value;
    if (state.tab === 'recommendations') {
      shown.clear();
      renderRecommended();
    } else renderResults();
  });
  on('submit', (e) => {
    if (e.target.id !== 'filters') return;
    e.preventDefault();
    document.activeElement.blur();
  });
  on('hashchange', route, window);

  try {
    if (!data) {
      data = await load('library');
      data.recommendations ??= [];
      const today = new Date().toISOString().slice(0, 10);
      for (const x of data.titles) x.fresh &&= x.fresh.map((f) => catchUp(f, today));
      byId = new Map([...data.recommendations, ...data.sequels, ...data.titles].map((x) => [x.id, x]));
      for (const x of data.titles) {
        x.views.sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.order - b.order);
        x.search = fold(`${x.en} ${x.uk ?? ''} ${x.year}`);
      }
    }
    if (!data.actors) {
      const top = load('top').then(addTop, () => prepareRecommendations());
      const hash = location.hash.slice(1);
      if (hash === 'recommendations' || (/^tt\d+$/.test(hash) && !byId.has(hash))) await top;
      else top.then(() => $('#picked') && renderRecommendations());
    }
    if (VIEWS[location.hash.slice(1)]) state.tab = location.hash.slice(1);
    renderTab();
    route();
  } catch (err) {
    console.error(err);
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
  }
}
