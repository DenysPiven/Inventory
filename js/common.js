// Shared by every section of the site: the menu, the language and small formatters.
export const LOCALES = { uk: 'uk-UA', en: 'en-GB' };
export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function savedLang() {
  try {
    const saved = localStorage.getItem('lang');
    if (LOCALES[saved]) return saved;
  } catch { /* storage can be unavailable */ }
  return 'uk';
}
export function saveLang(lang) {
  try { localStorage.setItem('lang', lang); } catch { /* not critical */ }
}

export const num = (n, lang) => new Intl.NumberFormat(LOCALES[lang]).format(n);
export const one = (n, lang) => new Intl.NumberFormat(LOCALES[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
export const plural = (n, forms, lang) => `${num(n, lang)} ${forms[new Intl.PluralRules(LOCALES[lang]).select(n)] ?? forms.other}`;

export const ROOT = new URL('../', import.meta.url);

// Listeners live as long as the section they belong to.
let life = new AbortController();
export const on = (type, handler, target = document) => target.addEventListener(type, handler, { signal: life.signal });
export const onLeave = (run) => life.signal.addEventListener('abort', run);
export function leave() {
  life.abort();
  life = new AbortController();
}

// Every data file is fetched once per visit.
const files = new Map();
export function load(name) {
  if (!files.has(name)) {
    files.set(name, fetch(new URL(`data/${name}.json`, ROOT), { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error(res.status);
      return res.json();
    }));
    files.get(name).catch(() => files.delete(name));
  }
  return files.get(name);
}

export const SECTIONS = [
  { id: 'films', data: 'library', color: '#4a0b17', path: '', uk: 'Фільми', en: 'Movies' },
  { id: 'books', data: 'books', color: '#12284a', path: 'books/', uk: 'Книжки', en: 'Books' },
  { id: 'games', data: 'games', color: '#0d4030', path: 'boardgames/', uk: 'Настілки', en: 'Board games' },
  { id: 'videogames', data: 'videogames', color: '#101318', path: 'videogames/', uk: '<span>Відео</span>ігри', en: '<span>Video </span>games' },
  { id: 'music', data: 'music', color: '#e8ac22', path: 'music/', uk: 'Музика', en: 'Music' },
  { id: 'wishlist', data: 'wishlist', color: '#8fd8ce', path: 'wishlist/', uk: 'Вішліст', en: 'Wishlist' },
];
export function renderSections(current, lang) {
  const menu = $('#sections');
  menu.setAttribute('aria-label', lang === 'uk' ? 'Розділи' : 'Sections');
  menu.innerHTML = SECTIONS.map((s) => `<a href="${new URL(s.path, ROOT)}"${s.id === current ? ' aria-current="page"' : ''}>${s[lang]}</a>`).join('');
  // On a phone the last sections start outside the screen.
  const open = $('[aria-current]', menu);
  if (open) menu.scrollLeft = open.offsetLeft + open.offsetWidth - menu.offsetLeft - menu.clientWidth;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
  document.documentElement.lang = lang;
}

export const moreProjects = (lang) => `<a href="https://denyspiven.github.io/Side-Projects/">${lang === 'uk' ? 'Інші проєкти' : 'More projects'}</a>`;

// A card opens for #id and closes back to the page.
export function setupCard(find, render) {
  const card = $('#card');
  const route = () => {
    const item = find(decodeURIComponent(location.hash.slice(1)));
    if (item) {
      card.innerHTML = render(item);
      if (!card.open) card.showModal();
      card.scrollTop = 0;
    } else if (card.open) card.close();
  };
  on('close', () => location.hash && history.replaceState(null, '', location.pathname), card);
  on('click', (e) => e.target === card && card.close(), card);
  on('hashchange', route, window);
  route();
}

// Horizontal bars: [label, value, text].
export const rows = (items) => {
  const max = Math.max(1, ...items.map((i) => i[1]));
  return `<ol class="rows">${items.map(([name, n, text, href]) =>
    `<li>${href ? `<a href="${href}">${esc(name)}</a>` : `<span>${esc(name)}</span>`}<b>${text ?? n}</b><i style="width:${(n / max) * 100}%"></i></li>`).join('')}</ol>`;
};
