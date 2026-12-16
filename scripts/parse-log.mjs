// Parses data/log.txt into a flat list of entries.

function parseRange(text) {
  const out = [];
  for (const part of text.split(',')) {
    const [from, to = from] = part.split('-').map(Number);
    for (let n = from; n <= to; n++) out.push(n);
  }
  return out;
}

// "S1-3,4E1-16" -> { seasons: [1, 2, 3], partial: { 4: [1, 16] } }
function parseSeasons(text) {
  const seasons = [];
  const partial = {};
  for (const part of text.slice(1).split(',')) {
    const m = part.match(/^(\d+)E(\d+)(?:-(\d+))?$/);
    if (m) partial[m[1]] = [Number(m[2]), Number(m[3] ?? m[2])];
    else seasons.push(...parseRange(part));
  }
  return { seasons, partial };
}

const LINE = /^(.*) \((\d{4})\)((?: (?:tt\d+|S\d[\dE,-]*|E\d+-\d+|\*|=\d+|\?|~))*)$/;

export function parseLog(text) {
  const entries = [];
  let date = null;
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    if (line.startsWith('#')) {
      date = line.slice(1).trim();
      if (!/^(\d{4}(-\d\d-\d\d)?|undated|planned)$/.test(date)) throw new Error(`Line ${i + 1}: bad date "${date}"`);
      continue;
    }
    if (line.startsWith('>')) {
      const [en, uk = en] = line.slice(1).split('||').map((s) => s.trim());
      entries.at(-1).note = { en, uk };
      continue;
    }
    const m = line.match(LINE);
    if (!m || !date) throw new Error(`Line ${i + 1}: cannot read "${line}"`);
    const entry = { order: entries.length, title: m[1], year: Number(m[2]), date, series: false };
    for (const token of m[3].trim().split(' ').filter(Boolean)) {
      if (token.startsWith('tt')) entry.id = token;
      else if (token === '*') entry.favourite = true;
      else if (token === '~') entry.recap = true;
      else if (token === '?') entry.unsure = true;
      else if (token.startsWith('=')) entry.myRating = Number(token.slice(1));
      else if (token.startsWith('E')) {
        entry.series = true;
        entry.absolute = Number(token.split('-')[1]);
      } else Object.assign(entry, { series: true }, parseSeasons(token));
    }
    entries.push(entry);
  }
  return entries;
}
