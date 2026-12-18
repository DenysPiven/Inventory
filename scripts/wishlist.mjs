// Publishes the wishlist for the site: node scripts/wishlist.mjs [file]
import { readFile, writeFile } from 'node:fs/promises';

const list = JSON.parse(await readFile(process.argv[2] ?? '.local/wishlist/site.json', 'utf8'));
await writeFile('data/wishlist.json', `${JSON.stringify(list, null, 1)}\n`);
console.log(`${list.length} wishes written`);
