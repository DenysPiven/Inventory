// Adds covers and review scores from the Steam store to the games of other platforms.
import { readFile, writeFile } from 'node:fs/promises';

const FILE = new URL('../data/moregames.json', import.meta.url);
const state = JSON.parse(await readFile(FILE, 'utf8'));
const ids = [...new Set(state.games.map((g) => g.steam).filter(Boolean))];
let found = 0;
try {
  for (let i = 0; i < ids.length; i += 50) {
    const input = { ids: ids.slice(i, i + 50).map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true, include_reviews: true } };
    const res = await fetch(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    for (const item of (await res.json()).response.store_items ?? []) {
      const { asset_url_format: format, library_capsule: cover } = item.assets ?? {};
      for (const game of state.games.filter((g) => g.steam === String(item.appid))) {
        if (cover) game.cover = format.replace('steam/apps/', '').replace(`${game.steam}/`, '').replace('${FILENAME}', cover);
        if (item.reviews?.summary_filtered?.review_count) game.liked = item.reviews.summary_filtered.percent_positive;
        found++;
      }
    }
  }
} catch (err) {
  console.log(`::warning::The Steam store was skipped: ${err.message}`);
}
await writeFile(FILE, JSON.stringify(state).replace(/\{"id"/g, '\n{"id"') + '\n');
console.log(`${state.games.length} games from other platforms, ${found} with Steam details`);
