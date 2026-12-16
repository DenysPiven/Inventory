// Reads a shared Google Sheet, including cell colours, without an API key.
import { inflateRawSync } from 'node:zlib';

function unzip(buffer) {
  const files = {};
  let at = buffer.readUInt32LE(buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16);
  while (buffer.readUInt32LE(at) === 0x02014b50) {
    const [method, size, nameLength] = [buffer.readUInt16LE(at + 10), buffer.readUInt32LE(at + 20), buffer.readUInt16LE(at + 28)];
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const local = buffer.readUInt32LE(at + 42);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    if (/\.(xml|rels)$/.test(name)) files[name] = (method ? inflateRawSync(data) : data).toString('utf8');
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

const decode = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (all, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e])
  .replace(/&#(\d+);/g, (all, n) => String.fromCodePoint(Number(n)));
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

// Returns { "Sheet name": [{ A: { text, color }, B: ... }, ...] } for the visible sheets.
export async function readSheet(id) {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok || !/spreadsheetml/.test(res.headers.get('content-type'))) throw new Error(`The sheet cannot be read (HTTP ${res.status})`);
  const files = unzip(Buffer.from(await res.arrayBuffer()));
  const strings = [...files['xl/sharedStrings.xml'].matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, s]) => decode([...s.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join('')));
  const styles = files['xl/styles.xml'];
  const fills = [...styles.match(/<fills[\s\S]*?<\/fills>/)[0].matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map(([, f]) => attr(f.match(/<fgColor[^>]*>/)?.[0] ?? '', 'rgb'));
  const formats = [...styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)[0].matchAll(/<xf [^>]*>/g)].map(([x]) => fills[Number(attr(x, 'fillId'))]);
  const targets = Object.fromEntries([...files['xl/_rels/workbook.xml.rels'].matchAll(/<Relationship [^>]*>/g)].map(([r]) => [attr(r, 'Id'), attr(r, 'Target')]));

  const out = {};
  for (const [sheet] of files['xl/workbook.xml'].matchAll(/<sheet [^>]*>/g)) {
    if (/hidden/i.test(attr(sheet, 'state') ?? '')) continue;
    const xml = files[`xl/${targets[attr(sheet, 'r:id')].replace(/^\/?xl\//, '')}`];
    out[decode(attr(sheet, 'name'))] = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) =>
      Object.fromEntries([...row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, tag, body = '']) => {
        const value = body.match(/<v>([^<]*)<\/v>/)?.[1];
        const text = value === undefined ? '' : / t="s"/.test(` ${tag}`) ? strings[Number(value)] : decode(value);
        return [attr(tag, 'r').replace(/\d+/, ''), { text: text.trim(), color: formats[Number(attr(tag, 's') ?? 0)] }];
      }))).filter((row) => row.A?.text || row.B?.text);
  }
  return out;
}
