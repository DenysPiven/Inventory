// Matches my favourite songs with YouTube Music: covers, albums and public play counts.
// Run on my computer to pick up new files: node scripts/music.mjs "<folder with songs>"
// Subfolders are never read. Without a folder only the saved songs are refreshed.
import { execFile } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FILE = new URL('../data/music.json', import.meta.url);
const state = JSON.parse(await readFile(FILE, 'utf8').catch(() => '{"songs":[]}'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const fold = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\bfeat\..*/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = (s) => new Set(fold(s).split(' ').filter(Boolean));
// Share of the words of a that b also has.
const overlap = (a, b) => {
  const [x, y] = [words(a), words(b)];
  return x.size ? [...x].filter((w) => y.has(w)).length / x.size : 0;
};
const seconds = (text) => text?.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
const amount = (text) => {
  const [, n, unit] = text?.match(/([\d.]+)([KMB]?) (?:plays|views)/) ?? [];
  return n ? Math.round(Number(n) * { '': 1, K: 1e3, M: 1e6, B: 1e9 }[unit]) : undefined;
};

const FILTERS = { songs: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==', videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA==' };
async function search(query, kind) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://music.youtube.com', 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143 Safari/537.36' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'en', gl: 'US' } }, query, params: FILTERS[kind] }),
      signal: AbortSignal.timeout(30000),
    }).catch(() => ({}));
    if (res.ok) return read(await res.json(), kind);
    if (attempt === 3) throw new Error(`YouTube Music: HTTP ${res.status ?? 'error'}`);
    await sleep(5000 * attempt);
  }
}

function read(json, kind) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.musicResponsiveListItemRenderer) found.push(node.musicResponsiveListItemRenderer);
    else for (const key in node) walk(node[key]);
  };
  walk(json);
  return found.filter((x) => x.playlistItemData?.videoId).map((x) => {
    const columns = x.flexColumns.map((c) => c.musicResponsiveListItemFlexColumnRenderer.text.runs?.map((r) => r.text).join('') ?? '');
    const parts = columns[1].split(' • ');
    return {
      id: x.playlistItemData.videoId, title: columns[0], artist: parts[0], album: kind === 'songs' && parts.length > 2 && !/ (views|plays)$/.test(parts[1]) ? parts[1] : undefined,
      seconds: seconds(parts.at(-1)), plays: amount(columns[2]) ?? amount(columns[1]), video: kind === 'videos' || undefined,
      cover: x.thumbnail?.musicThumbnailRenderer.thumbnail.thumbnails.at(-1).url.replace(/=w\d+-h\d+.*$/, ''),
    };
  });
}

// Versions that only count when the file is named so.
const VERSION = /\b(instrumental|karaoke|live|remix|sped up|slowed|acoustic|cover|demo|8d|nightcore)\b/i;
function score(song, hit) {
  const title = (overlap(song.title, hit.title) + overlap(hit.title, song.title)) / 2;
  const artist = hit.video ? overlap(song.artist, `${hit.artist} ${hit.title}`) : overlap(song.artist, hit.artist);
  const gap = song.length ? Math.abs(song.length - (hit.seconds ?? 0)) : 5;
  const version = VERSION.test(hit.title) !== VERSION.test(song.title) ? -1.5 : 0;
  // Of equal matches the one people really listen to is the original.
  const heard = Math.log10((hit.plays ?? 0) + 1) / 8;
  return version + heard + title * 4 + artist * 4 + (gap <= 3 ? 2 : gap <= 12 ? 1 : gap > 45 ? -1 : 0);
}

async function match(song) {
  // "query" in the data replaces the search for a song that is filed under another name.
  const query = song.query ?? `${song.artist} ${song.title}`;
  const rank = (hits) => hits.slice(0, 8).map((hit) => ({ ...hit, score: score(song, hit) })).sort((a, b) => b.score - a.score)[0];
  let best = rank(await search(query, 'songs'));
  if (!best || best.score < 8) {
    const video = rank(await search(query, 'videos'));
    if (video && video.score > (best?.score ?? 0) + 0.5) best = video;
  }
  return best;
}

// The year of the first release, which an album on YouTube Music often hides behind a remaster.
async function firstYear(song) {
  const clean = (s) => s.replace(/\(.*?\)|feat\..*/g, '').replace(/["\\]/g, '').trim();
  const query = `recording:"${clean(song.title)}" AND artist:"${clean(song.artist)}" AND status:official`;
  let res;
  for (let attempt = 1; attempt <= 5 && !res?.ok; attempt++) {
    await sleep(1100 * attempt);
    res = await fetch(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=50&query=${encodeURIComponent(query)}`, { headers: { 'user-agent': 'music-shelf/1.0' }, signal: AbortSignal.timeout(30000) }).catch(() => ({}));
  }
  if (!res.ok) return undefined;
  const years = (await res.json()).recordings.filter((r) => r.score >= 90 && fold(r.title) === fold(song.title)).map((r) => Number(r['first-release-date']?.slice(0, 4))).filter(Boolean);
  return years.length ? Math.min(...years) : null;
}

const folder = process.argv[2];
if (folder) {
  const files = (await readdir(folder, { withFileTypes: true })).filter((f) => f.isFile() && /\.(mp3|m4a)$/i.test(f.name)).map((f) => f.name.normalize('NFC'));
  const keys = files.map((f) => f.replace(/\.\w+$/, ''));
  state.songs = state.songs.filter((s) => keys.includes(s.key));
  for (const [i, key] of keys.entries()) {
    if (state.songs.some((s) => s.key === key)) continue;
    const at = key.indexOf(' - ');
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${folder}/${files[i]}`]);
    state.songs.push({ key, artist: key.slice(0, at), title: key.slice(at + 3), length: Math.round(Number(stdout)) });
  }
}

let failed = 0;
for (const song of state.songs) {
  if (song.skip) continue; // not on YouTube Music
  try {
    const hit = await match(song);
    if (!hit) throw new Error('nothing found');
    // A match never changes by itself, only its numbers do.
    if (song.id && song.id !== hit.id) continue;
    const sure = song.id ? song.sure : hit.score >= 9 || song.query ? undefined : false;
    Object.assign(song, { id: hit.id, album: hit.album, plays: hit.plays, cover: hit.cover, video: hit.video, sure });
    if (song.year === undefined) song.year = await firstYear(song);
  } catch (err) {
    console.log(`::warning::${song.key}: ${err.message}`);
    if (++failed === 10) break;
  }
  await sleep(200);
}
if (!failed) state.updated = new Date().toISOString().slice(0, 10);
state.songs.sort((a, b) => a.key.localeCompare(b.key, 'uk'));
await writeFile(FILE, JSON.stringify(state, null, 1) + '\n');
console.log(`${state.songs.length} songs, ${state.songs.filter((s) => s.sure === false).length} to check, ${failed} failed`);
