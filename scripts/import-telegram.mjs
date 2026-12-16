// Adds new posts of the Telegram channel to data/log.txt. Run before build.mjs.
// In a post, "+ Title" means seen without a date and "- Title" means planned.
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { fetchPosts, parseLine, findTitle } from './telegram.mjs';

const path = (name) => new URL(`../data/${name}`, import.meta.url);
const state = JSON.parse(await readFile(path('telegram.json'), 'utf8'));
if (!state.channel) {
  console.log('No Telegram channel is set in data/telegram.json');
  process.exit(0);
}

let all;
try {
  all = await fetchPosts(state.channel);
} catch (err) {
  // The site should still be rebuilt when Telegram is unavailable.
  console.log(`::warning::Telegram import skipped: ${err.message}`);
  process.exit(0);
}

const posts = all.filter((p) => p.id > state.lastId);
const { titles: library } = JSON.parse(await readFile(path('library.json'), 'utf8'));
const kyivDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' });
const groups = new Map();
const review = [];
let added = 0;
let failed = false;
for (const post of posts) {
  const items = post.text.split('\n').map(parseLine).filter(Boolean);
  const checklist = items.filter((i) => i.mark).length > 1;
  try {
    const lines = [];
    const ids = [];
    for (const item of items) {
      if (checklist && !item.mark) continue;
      const hit = await findTitle(item, library);
      if (!hit) {
        review.push(`- Not found: **${item.title}** (post ${post.id})`);
        continue;
      }
      if (!hit.sure) review.push(`- Please check: **${item.title}** was matched to [${hit.name} (${hit.year})](https://www.imdb.com/title/${hit.id}/) (post ${post.id})`);
      ids.push(hit.id);
      const seasons = hit.series ? item.seasons ?? 'S1' : '';
      const day = item.mark === '+' ? 'undated' : item.mark && item.mark !== '*' ? 'planned' : kyivDay.format(new Date(post.time));
      lines.push([day, [`${hit.name} (${hit.year})`, hit.id, seasons, item.rating !== undefined && `=${item.rating}`, !hit.sure && '?'].filter(Boolean).join(' ')]);
    }
    for (const [day, line] of lines) {
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(line);
      added++;
    }
    if (ids.length) state.posts[post.id] = ids;
    state.lastId = post.id;
  } catch (err) {
    // Stop here: this post and the later ones are retried on the next run.
    console.log(`::warning::Stopped at post ${post.id}: ${err.message}`);
    failed = true;
    break;
  }
}

if (groups.size) await appendFile(path('log.txt'), [...groups].map(([day, lines]) => `# ${day}\n${lines.join('\n')}\n`).join(''));

// Reactions are read again every time, because they can be added to old posts.
const reactions = {};
for (const post of all) for (const id of post.reactions.length ? state.posts[post.id] ?? [] : []) {
  reactions[id] = [...new Set([...(reactions[id] ?? []), ...post.reactions])];
}
if (Object.keys(reactions).length) await writeFile(path('reactions.json'), JSON.stringify(reactions, null, 1) + '\n');
const list = Object.entries(state.posts).map(([id, ids]) => `    "${id}": ${JSON.stringify(ids)}`).join(',\n');
await writeFile(path('telegram.json'), `{\n  "channel": "${state.channel}",\n  "lastId": ${state.lastId},\n  "posts": {\n${list}\n  }\n}\n`);
if (review.length && process.env.REVIEW_FILE) await writeFile(process.env.REVIEW_FILE, review.join('\n') + '\n');
console.log(`${posts.length} new posts, ${added} titles added, ${review.length} to check${failed ? ', stopped early' : ''}`);
