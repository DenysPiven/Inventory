import { $, LOCALES, esc, fold, load, num, on, onLeave, plural, renderSections, rows, savedLang, saveLang, setupCard, moreProjects } from '../js/common.js';

const STRINGS = {
  uk: {
    brand: 'Музика', all: 'Усі', ukrainian: 'Українські', foreign: 'Іноземні', search: 'Пісня або виконавець', sort: 'Порядок',
    sorts: { artist: 'За виконавцем', title: 'За назвою', popular: 'Найпопулярніші', rare: 'Найрідкісніші', old: 'Спершу старі', fresh: 'Спершу нові' },
    none: 'Такої пісні в списку немає.', figures: 'У цифрах', straight: 'Стільки триватиме весь список, якщо слухати поспіль.',
    artists: 'Виконавців', ukCount: 'Українських пісень', oldest: 'Найстарша пісня', billion: 'Понад мільярд прослуховувань',
    byArtist: 'Найбільше пісень', byDecade: 'За десятиліттями', loved: 'Найпопулярніші у світі', hidden: 'Маловідомі знахідки', nineties: (d) => `${d}-ті`,
    album: 'Альбом', sound: 'Звук', tap: 'Клацни будь-де, щоб почути уривки.', play: 'Слухати уривок', pause: 'Зупинити', year: 'Рік', length: 'Тривалість', plays: 'Прослуховувань на YouTube Music', close: 'Закрити', listen: 'Слухати повністю', watch: 'Увімкнути',
    updated: 'Оновлено', data: 'Обкладинки й прослуховування всіх слухачів: YouTube Music. Уривки: Apple Music і Deezer. Роки: MusicBrainz.', failed: 'Список не завантажився. Онови сторінку.', min: 'хв', million: 'млн', billionShort: 'млрд', thousand: 'тис.',
    song: { one: 'пісня', few: 'пісні', many: 'пісень', other: 'пісні' }, hour: { one: 'година', few: 'години', many: 'годин', other: 'години' }, performer: { one: 'виконавець', few: 'виконавці', many: 'виконавців', other: 'виконавця' },
  },
  en: {
    brand: 'Music', all: 'All', ukrainian: 'Ukrainian', foreign: 'International', search: 'Song or artist', sort: 'Order',
    sorts: { artist: 'By artist', title: 'By title', popular: 'Most popular', rare: 'Least known', old: 'Oldest first', fresh: 'Newest first' },
    none: 'No such song on the list.', figures: 'In numbers', straight: 'That is how long the whole list plays without a break.',
    artists: 'Artists', ukCount: 'Ukrainian songs', oldest: 'Oldest song', billion: 'Over a billion plays',
    byArtist: 'Most songs', byDecade: 'By decade', loved: 'Most played in the world', hidden: 'Little-known finds', nineties: (d) => `${d}s`,
    album: 'Album', sound: 'Sound', tap: 'Click anywhere to hear the previews.', play: 'Play a preview', pause: 'Stop', year: 'Year', length: 'Length', plays: 'Plays on YouTube Music', close: 'Close', listen: 'Listen in full', watch: 'Play',
    updated: 'Updated', data: 'Covers and plays by all listeners: YouTube Music. Previews: Apple Music and Deezer. Years: MusicBrainz.', failed: 'The list did not load. Reload the page.', min: 'min', million: 'M', billionShort: 'B', thousand: 'K',
    song: { one: 'song', other: 'songs' }, hour: { one: 'hour', other: 'hours' }, performer: { one: 'artist', other: 'artists' },
  },
};
const state = { lang: savedLang(), show: 'all', sort: 'artist', q: '', sound: true };
try { state.sound = localStorage.getItem('sound') !== 'off'; } catch { /* storage can be unavailable */ }
let data;
const t = () => STRINGS[state.lang];
const count = (n, unit) => plural(n, t()[unit], state.lang);
const is = { all: () => true, ukrainian: (s) => s.ukrainian, foreign: (s) => !s.ukrainian };
const clock = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
// Pictures of videos come in one size.
const cover = (s, size) => s.cover && (s.cover.includes('ytimg.com') ? s.cover.split('?')[0] : `${s.cover}=w${size}-h${size}-l90-rj`);
const date = (d) => new Intl.DateTimeFormat(LOCALES[state.lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`)).replace(/ р\.$/, '');
function short(n) {
  const [value, unit] = n >= 1e9 ? [n / 1e9, t().billionShort] : n >= 1e6 ? [n / 1e6, t().million] : n >= 1e3 ? [n / 1e3, t().thousand] : [n, ''];
  const text = new Intl.NumberFormat(LOCALES[state.lang], { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
  return unit ? `${text}${state.lang === 'uk' ? ' ' : ''}${unit}` : text;
}
const lead = (s) => s.artist.replace(/ (feat\.|&) .*/, '');

const byArtist = (a, b) => a.artist.localeCompare(b.artist, state.lang) || a.title.localeCompare(b.title, state.lang);
const ORDERS = {
  artist: byArtist,
  title: (a, b) => a.title.localeCompare(b.title, state.lang),
  popular: (a, b) => (b.plays ?? 0) - (a.plays ?? 0),
  rare: (a, b) => (a.plays ?? Infinity) - (b.plays ?? Infinity) || byArtist(a, b),
  old: (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byArtist(a, b),
  fresh: (a, b) => (b.year ?? 0) - (a.year ?? 0) || byArtist(a, b),
};
function selection() {
  const q = fold(state.q);
  return data.songs.filter((s) => (q ? fold(`${s.artist} ${s.title}`).includes(q) : is[state.show](s))).sort(ORDERS[state.sort]);
}

/* Previews: they play under the mouse, or when a record is opened */

const audio = new Audio();
audio.volume = 0.7;
let playing; // the song the sound belongs to
let waiting; // the song that starts in a moment
let wanted; // the last song asked for, as an address can come late
let timer;
const bySlug = (slug) => data.songs.find((s) => s.slug === slug);
const isOn = (s) => playing === s && !audio.paused;
function mark() {
  for (const el of document.querySelectorAll('[data-song]')) el.classList.toggle('playing', isOn(bySlug(el.dataset.song)));
  const button = $('button.player');
  button?.setAttribute('aria-label', button.classList.contains('playing') ? t().pause : t().play);
}
for (const type of ['play', 'pause', 'ended']) audio.addEventListener(type, mark);
function stop() {
  clearTimeout(timer);
  waiting = undefined;
  wanted = undefined;
  $('.clip')?.remove();
  audio.pause();
}
// Deezer signs its addresses for a quarter of an hour, and only a script tag may ask for them.
const fresh = new Map();
function deezer(song) {
  const known = fresh.get(song.deezer);
  if (known && Date.now() - known.at < 6e5) return known.url;
  const url = new Promise((done) => {
    const name = `deezer${song.deezer}`;
    const script = document.createElement('script');
    const finish = (track) => { script.remove(); done(track?.preview); };
    window[name] = finish;
    script.onerror = () => { fresh.delete(song.deezer); finish(); };
    script.src = `https://api.deezer.com/track/${song.deezer}?output=jsonp&callback=${name}`;
    document.head.append(script);
  });
  fresh.set(song.deezer, { at: Date.now(), url });
  return url;
}
const hasPreview = (s) => s.preview || s.deezer;
// "noclip" in the data keeps the video of a song off the page.
const hasClip = (s) => s.id && !s.noclip;
async function play(song) {
  if (!song || !hasPreview(song) || isOn(song)) return;
  audio.pause();
  playing = song;
  wanted = song;
  const src = song.preview ?? await deezer(song);
  if (!src || wanted !== song) return;
  audio.src = src;
  try {
    await audio.play();
  } catch (err) {
    // Browsers keep a page silent until the first click on it.
    if (err.name === 'NotAllowedError' && $('#hint')) $('#hint').textContent = t().tap;
  }
}

const video = (s, name, start = 0) => `<iframe class="${name}" src="https://www.youtube-nocookie.com/embed/${s.id}?autoplay=1&playsinline=1&start=${start}" title="${esc(s.title)}" allow="autoplay; encrypted-media; fullscreen"></iframe>`;
// A song without a preview plays in a small official player over its sleeve.
function hover(song, el) {
  if (hasPreview(song)) {
    play(song);
    return;
  }
  if (!hasClip(song)) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    $('#hint').textContent = t().tap;
    return;
  }
  const poster = $('.poster', el);
  poster.insertAdjacentHTML('beforeend', video(song, 'clip', song.length > 120 ? 30 : 0));
  const clip = $('.clip', poster);
  const box = poster.getBoundingClientRect();
  const left = box.left + (box.width - clip.offsetWidth) / 2;
  clip.style.left = `${Math.max(8, Math.min(left, document.documentElement.clientWidth - clip.offsetWidth - 8)) - box.left}px`;
}

const sleeve = (s) => `<a class="tile record${isOn(s) ? ' playing' : ''}" href="#${s.slug}" data-song="${s.slug}">
  <span class="poster"><i class="disc" aria-hidden="true"></i>${s.cover ? `<img src="${esc(cover(s, 320))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="noposter">${esc(s.artist)}</span>`}</span>
  <span class="name">${esc(s.title)}</span>
  <span class="meta"><span>${esc(s.artist)}</span></span></a>`;

function results() {
  const list = selection();
  $('#results').innerHTML = `<div class="total"><span>${count(list.length, 'song')} <span id="hint"></span></span><button type="button" class="check" data-sound aria-pressed="${state.sound}">${t().sound}</button></div>
    ${list.length ? `<div class="grid">${list.map(sleeve).join('')}</div>` : `<p class="empty">${t().none}</p>`}`;
}

function figures() {
  const s = t();
  const { songs } = data;
  const artists = new Map();
  const decades = new Map();
  for (const x of songs) {
    artists.set(lead(x), (artists.get(lead(x)) ?? 0) + 1);
    if (x.year) decades.set(Math.floor(x.year / 10) * 10, (decades.get(Math.floor(x.year / 10) * 10) ?? 0) + 1);
  }
  const heard = songs.filter((x) => x.plays && x.sure !== false);
  const total = songs.reduce((sum, x) => sum + x.length, 0);
  const facts = [[artists.size, s.artists], [songs.filter(is.ukrainian).length, s.ukCount], [Math.min(...songs.map((x) => x.year ?? 9999)), s.oldest], [heard.filter((x) => x.plays >= 1e9).length, s.billion]];
  const block = (head, html) => `<section><h2>${head}</h2>${html}</section>`;
  const line = (x, value) => [`${x.artist}, ${x.title}`, value, short(x.plays), `#${x.slug}`];
  const known = [...heard].sort(ORDERS.popular);
  const rare = known.slice(-7).reverse();
  return `<section class="figures"><h2>${s.figures}</h2><p class="huge">${count(Math.round(total / 3600), 'hour')}</p><p class="hint">${s.straight}</p>
    <dl class="facts">${facts.map(([n, label]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl></section>
    <div class="columns">${block(s.byArtist, rows([...artists].sort((a, b) => b[1] - a[1]).slice(0, 8)))}${block(s.byDecade, rows([...decades].sort((a, b) => b[0] - a[0]).map(([d, n]) => [s.nineties(d), n])))}
    ${block(s.loved, rows(known.slice(0, 7).map((x) => line(x, x.plays))))}${block(s.hidden, rows(rare.map((x) => line(x, x.plays))))}</div>`;
}

function card(x) {
  const s = t();
  const facts = [x.album && [s.album, x.album], x.year && [s.year, x.year], [s.length, clock(x.length)], x.plays && [s.plays, short(x.plays)]].filter(Boolean);
  const playable = hasPreview(x) || hasClip(x);
  return `<form method="dialog"><button class="close" aria-label="${s.close}">×</button></form>
    <${playable ? `button type="button" aria-label="${isOn(x) ? s.pause : hasPreview(x) ? s.play : s.watch}"` : 'span'} class="player${isOn(x) ? ' playing' : ''}" data-song="${x.slug}"><i class="disc"></i>${x.cover ? `<img src="${esc(cover(x, 544))}" alt="" referrerpolicy="no-referrer">` : ''}${playable ? '<i class="key"></i></button>' : '</span>'}
    <div class="info"><h2>${esc(x.title)}</h2><p class="other">${esc(x.artist)}</p>
      <ul>${facts.map(([k, v]) => `<li>${k}: <b>${esc(v)}</b></li>`).join('')}</ul>
      <h3>${s.listen}</h3>
      <p class="links">${x.id ? `<a class="button solid" href="https://music.youtube.com/watch?v=${x.id}" target="_blank" rel="noopener">YouTube Music</a>` : ''}
        <a class="button spotify" href="https://open.spotify.com/search/${encodeURIComponent(`${lead(x)} ${x.title}`)}" target="_blank" rel="noopener">Spotify</a></p></div>`;
}

function render() {
  const s = t();
  renderSections('music', state.lang);
  document.title = s.brand;
  $('#brand').textContent = s.brand;
  const artists = new Set(data.songs.map(lead)).size;
  $('#tagline').textContent = `${count(data.songs.length, 'song')}, ${count(artists, 'performer')}`;
  $('#main').innerHTML = `<form class="filters" id="filters">
      <div class="types" role="group">${Object.keys(is).map((k) => `<button type="button" data-show="${k}" aria-pressed="${state.show === k}">${s[k]}</button>`).join('')}</div>
      <div class="selects"><label><span>${s.search}</span><input type="search" name="q" value="${esc(state.q)}" autocomplete="off" enterkeyhint="search"></label>
        <label><span>${s.sort}</span><select name="sort">${Object.entries(s.sorts).map(([k, text]) => `<option value="${k}"${state.sort === k ? ' selected' : ''}>${text}</option>`).join('')}</select></label></div>
    </form>
    <div id="results" aria-live="polite"></div>
    ${figures()}`;
  results();
  $('#footer').innerHTML = `<p>${s.updated}: ${date(data.updated)}. ${s.data}</p>${moreProjects(state.lang)}`;
}

export async function start() {
  state.lang = savedLang();
  onLeave(stop);
  on('pointerover', (e) => {
    const el = e.pointerType === 'mouse' && e.target.closest('.record');
    if (!el || !state.sound || $('#card').open) return;
    const song = bySlug(el.dataset.song);
    if (waiting === song) return;
    stop();
    waiting = song;
    timer = setTimeout(hover, 200, song, el);
  });
  on('pointerout', (e) => {
    const el = e.pointerType === 'mouse' && e.target.closest('.record');
    if (el && !el.contains(e.relatedTarget) && !$('#card').open) stop();
  });
  on('close', () => { stop(); $('#card .video')?.remove(); }, $('#card'));
  on('click', (e) => {
    if ($('#hint')) $('#hint').textContent = '';
    // The sound has to start inside the tap itself, or phones refuse it.
    const song = bySlug(e.target.closest('main a[href^="#"]')?.getAttribute('href').slice(1));
    if (song && state.sound) {
      clearTimeout(timer);
      $('.clip')?.remove();
      play(song);
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('.player')) {
      const own = bySlug(b.dataset.song);
      // A song without a preview plays in the official player, in place of the record.
      if (!hasPreview(own)) b.outerHTML = video(own, 'video');
      else if (isOn(own)) stop();
      else play(own);
    } else if ('sound' in b.dataset) {
      state.sound = !state.sound;
      b.setAttribute('aria-pressed', state.sound);
      if (!state.sound) stop();
      try { localStorage.setItem('sound', state.sound ? 'on' : 'off'); } catch { /* not critical */ }
    }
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
      data = await load('music');
      data.songs.forEach((s, i) => { s.slug = s.id ?? `song-${i}`; s.ukrainian ??= /[а-яіїєґ]/i.test(s.key); });
    }
    render();
    setupCard((id) => data.songs.find((s) => s.slug === id), card);
  } catch (err) {
    console.error(err);
    $('#main').innerHTML = `<p class="empty">${t().failed}</p>`;
  }
}
