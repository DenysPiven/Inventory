// Opens the section named in the address and swaps sections without reloading the page.
import { $, ROOT, SECTIONS, leave, load } from './common.js';

const at = (path) => SECTIONS.find((s) => new URL(s.path, ROOT).pathname === path.replace(/index\.html$/, ''));
const code = (s) => import(s.id === 'films' ? './app.js' : `../${s.path}app.js`);
const scrolls = new Map();
let current;
let wanted;

// A style sheet waits with media="not all", so switching to it is instant.
function look(s) {
  if (s.id === 'films') return undefined;
  let link = $(`link[data-look=${s.id}]`);
  if (!link) {
    link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL(`${s.path}style.css`, ROOT), media: 'not all' });
    link.dataset.look = s.id;
    link.ready = new Promise((done) => { link.onload = link.onerror = done; });
    document.head.append(link);
  }
  return link.ready;
}
const prepare = (s) => Promise.all([code(s), look(s), load(s.data).catch(() => {})]);

async function show(s, top = 0) {
  wanted = s;
  const [app] = await prepare(s);
  if (wanted !== s) return;
  leave();
  if ($('#card').open) $('#card').close();
  document.documentElement.dataset.section = s.id;
  for (const link of document.querySelectorAll('[data-look]')) link.media = link.dataset.look === s.id ? 'all' : 'not all';
  $('meta[name=theme-color]').content = s.color;
  $('link[rel=icon]').href = new URL(s.id === 'films' ? 'assets/icon.svg' : `${s.path}icon.svg`, ROOT);
  await app.start();
  if (current) scrollTo({ top, behavior: 'instant' });
  current = s;
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('#sections a');
  if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const next = at(new URL(link.href).pathname);
  if (next === wanted) return;
  scrolls.set(location.pathname, scrollY);
  history.pushState(null, '', link.href);
  show(next).catch(() => location.reload());
});
addEventListener('popstate', () => {
  const next = at(location.pathname);
  if (!next || next === wanted) return;
  scrolls.set(new URL(current.path, ROOT).pathname, scrollY);
  show(next, scrolls.get(location.pathname)).catch(() => location.reload());
});

history.scrollRestoration = 'manual';
await show(at(location.pathname) ?? SECTIONS[0]);
// The other sections load quietly while this one is being read.
const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 800));
idle(async () => {
  for (const s of SECTIONS) if (s !== current) await prepare(s).catch(() => {});
});
