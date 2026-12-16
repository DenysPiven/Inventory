// Reads a public Telegram channel through its web preview (t.me/s/<channel>) without any key or account.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) =>
  e[0] !== '#' ? ENTITIES[e] ?? all : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));

function parsePage(html) {
  return html.split('<div class="tgme_widget_message_wrap').slice(1).map((block) => {
    const id = Number(block.match(/data-post="[^"/]+\/(\d+)"/)?.[1]);
    const time = block.match(/<time datetime="([^"]+)" class="time"/)?.[1] ?? block.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
    const body = block.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '';
    const text = decode(body.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim();
    const photo = block.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1];
    return { id, time, text, photo };
  }).filter((m) => m.id && m.time);
}

async function page(channel, before) {
  const res = await fetch(`https://t.me/s/${channel}${before ? `?before=${before}` : ''}`, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (res.status !== 200) throw new Error(`The channel "${channel}" has no public preview (HTTP ${res.status})`);
  return parsePage(await res.text());
}

// Posts newer than lastId, oldest first.
export async function fetchPosts(channel, lastId = 0) {
  const posts = new Map();
  for (let before = 0, n = 0; n < 200; n++) {
    const found = await page(channel, before);
    if (!found.length) break;
    for (const p of found) posts.set(p.id, p);
    const oldest = Math.min(...found.map((p) => p.id));
    if (oldest <= lastId + 1 || oldest === before) break;
    before = oldest;
  }
  return [...posts.values()].filter((p) => p.id > lastId).sort((a, b) => a.id - b.id);
}

export const fetchPost = async (channel, id) => (await page(channel, id + 1)).find((p) => p.id === id);
