// Updates the Steam library. Hours come from the Steam Web API when STEAM_KEY is set,
// otherwise from the Steam client on this computer. Without both the saved hours stay.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

const FILE = new URL('../data/videogames.json', import.meta.url);
const state = JSON.parse(await readFile(FILE, 'utf8'));
const games = new Map(state.games.map((g) => [g.id, g]));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const day = (seconds) => (seconds > 1e9 ? new Date(seconds * 1000).toISOString().slice(0, 10) : undefined);
const HEADERS = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143 Safari/537.36' };
const problems = [];

async function fromApi(key) {
  const query = new URLSearchParams({ key, steamid: state.steamId, include_played_free_games: '1', format: 'json' });
  const res = await fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?${query}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Steam answered HTTP ${res.status}`);
  return (await res.json()).response.games?.map((g) => ({ id: String(g.appid), minutes: g.playtime_forever, last: g.rtime_last_played }));
}

async function fromClient() {
  const root = `${homedir()}/Library/Application Support/Steam/userdata`;
  const account = String(BigInt(state.steamId) - 76561197960265728n);
  if (!(await readdir(root).catch(() => [])).includes(account)) return undefined;
  const found = new Map();
  const path = [];
  let name = '';
  for (const raw of (await readFile(`${root}/${account}/config/localconfig.vdf`, 'utf8')).split('\n')) {
    const line = raw.trim();
    const pair = line.match(/^"(LastPlayed|Playtime)"\s+"(\d+)"$/);
    if (line === '{') path.push(name);
    else if (line === '}') path.pop();
    else if (pair && path.at(-2)?.toLowerCase() === 'apps') {
      const game = found.get(path.at(-1)) ?? { id: path.at(-1), minutes: 0 };
      game[pair[1] === 'Playtime' ? 'minutes' : 'last'] = Number(pair[2]);
      found.set(game.id, game);
    } else name = line.match(/^"([^"]*)"$/)?.[1] ?? name;
  }
  return [...found.values()];
}

const changed = new Set();
try {
  const owned = process.env.STEAM_KEY ? await fromApi(process.env.STEAM_KEY) : await fromClient();
  for (const { id, minutes, last } of owned ?? []) {
    const game = games.get(id) ?? { id };
    const hours = Math.round(minutes / 6) / 10;
    if (game.hours !== hours) changed.add(id);
    Object.assign(game, { hours, last: day(last) ?? game.last });
    games.set(id, game);
  }
  if (owned?.length) state.owned = Math.max(state.owned ?? 0, owned.length);
} catch (err) {
  problems.push(`The hours were not updated: ${err.message}`);
}

// Names, covers and review scores from the store. Games removed from sale keep their saved name.
const ids = [...games.keys()];
for (let i = 0; i < ids.length; i += 50) {
  const input = { ids: ids.slice(i, i + 50).map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true, include_release: true, include_reviews: true } };
  try {
    const res = await fetch(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    for (const item of (await res.json()).response.store_items ?? []) {
      const game = games.get(String(item.appid ?? item.id));
      if (!game || !item.name) continue;
      const { asset_url_format: format, library_capsule: cover } = item.assets ?? {};
      const released = item.release?.original_steam_release_date ?? item.release?.steam_release_date;
      Object.assign(game, {
        name: item.name,
        tool: ![0, 1, 2].includes(item.type) || undefined,
        cover: cover ? format.replace('steam/apps/', '').replace(`${game.id}/`, '').replace('${FILENAME}', cover) : undefined,
        year: released ? new Date(released * 1000).getUTCFullYear() : undefined,
        liked: item.reviews?.summary_filtered?.review_count ? item.reviews.summary_filtered.percent_positive : undefined,
      });
    }
  } catch (err) {
    problems.push(`The Steam store was skipped: ${err.message}`);
    break;
  }
}

// Achievements show which games were really played and which were only left running.
for (const game of games.values()) {
  if (!changed.has(game.id) && game.of !== undefined) continue;
  try {
    const res = await fetch(`https://steamcommunity.com/profiles/${state.steamId}/stats/${game.id}/achievements/?l=english`, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const found = text.match(/Achievements: (\d+) \/ (\d+)/) ?? text.match(/(\d+) of (\d+) \(\d+%\)/) ?? text.match(/(\d+) ?\/ ?(\d+) ?\(\d+%\)/);
    [game.done, game.of] = found && Number(found[1]) <= Number(found[2]) ? [Number(found[1]), Number(found[2])] : [undefined, 0];
  } catch (err) {
    problems.push(`Achievements of ${game.name ?? game.id}: ${err.message}`);
  }
  await sleep(250);
}

// A correction in "mine" always wins over the guess.
for (const game of games.values()) game.played = (state.mine[game.id] ?? (game.done >= 2 || game.hours >= 100)) || undefined;

state.games = [...games.values()].sort((a, b) => b.hours - a.hours);
if (!problems.length) state.updated = new Date().toISOString().slice(0, 10);
await writeFile(FILE, JSON.stringify(state).replace(/\{"id"/g, '\n{"id"') + '\n');
for (const p of problems.slice(0, 10)) console.log(`::warning::${p}`);
console.log(`${games.size} games, ${state.games.filter((g) => g.played).length} played, ${changed.size} with new hours`);
