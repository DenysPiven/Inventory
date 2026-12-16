# Kinoteka

Every film, series and anime I have watched: dates, IMDb links and ratings, search, yearly stats, and a list of new seasons and sequels to catch up on. Ukrainian and English.

**https://denyspiven.github.io/Kinoteka/**

## Adding a title

New posts of a public Telegram channel (set in `data/telegram.json`) are imported once a week. A post is simply a title, as in `Severance (1-2 seasons)` or `Розрив (1-2 сезони)`; in a list, `+` means seen without a date and `-` means planned. Reactions are read once, together with a new post, and shape the Top 100 (👎 and 🥱 keep a title out). Titles that could not be matched with certainty are collected in a GitHub issue.

To add or fix something by hand, edit [`data/log.txt`](data/log.txt) and commit. The site rebuilds itself in a few minutes.

```
# 2026-12-16
Interstellar (2014)
Severance (2022) S1-2 *
> A note in English || Нотатка українською
```

Use the original or English title and the release year. The full syntax (partial seasons, favourites, own ratings, plans) is described at the top of the file. If the wrong film is found, add its IMDb id: `Circle (2015) tt3118452`.

## How it works

- `data/log.txt` is the source of truth, edited by hand.
- `scripts/import-telegram.mjs` appends new channel posts to the log.
- `scripts/build.mjs` matches titles to IMDb and collects ratings, genres, episode dates, Ukrainian titles and sequels. It needs no API keys.
- `data/matches.json` remembers each match, so it never changes by itself.
- `data/overrides.json` fixes individual titles by IMDb id: `uk`, `en`, `runtime`, `ignoreSeasons`, `skip` (hide a sequel), `next` (ids of sequels Wikidata does not link).
- `data/telegram.json` holds the channel and the last imported post, `data/reactions.json` holds the reactions.
- `data/library.json` is generated and is the only data file the site loads.
- A GitHub Action imports new posts and rebuilds everything once a week and after each push, so new seasons appear without any work.

## Development

Plain HTML, CSS and JavaScript, no dependencies.

```bash
node scripts/build.mjs
python3 -m http.server 4173
```

Ratings and posters come from IMDb and Cinemeta, Ukrainian titles and sequels from Wikidata. Posters belong to their owners.
