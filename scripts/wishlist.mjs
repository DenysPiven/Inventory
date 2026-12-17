// Encrypts the wishlist for the site: WISHLIST_PASSWORD=... node scripts/wishlist.mjs [file]
// The readable list stays in .local/, which is never committed.
import { readFile, writeFile } from 'node:fs/promises';

const password = process.env.WISHLIST_PASSWORD;
if (!password) throw new Error('Set WISHLIST_PASSWORD');
const list = JSON.parse(await readFile(process.argv[2] ?? '.local/wishlist/site.json', 'utf8'));

const iterations = 600000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(list)));
const text = (bytes) => Buffer.from(bytes).toString('base64');
await writeFile('data/wishlist.json', `${JSON.stringify({ iterations, salt: text(salt), iv: text(iv), body: text(body) })}\n`);
console.log(`${list.length} wishes encrypted`);
