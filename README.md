# Inventory

My personal archive in sections, in Ukrainian and English:

- **[Movies](https://denyspiven.github.io/Inventory/)**: every movie, series and anime I have watched, with dates, ratings, yearly stats and new seasons to catch up on.
- **[Books](https://denyspiven.github.io/Inventory/books/)**: covers on a shelf, or spines as thick as the books, with my notes.
- **[Board games](https://denyspiven.github.io/Inventory/boardgames/)**: everything I have played, own or want, with prices and BoardGameGeek ratings.
- **[Video games](https://denyspiven.github.io/Inventory/videogames/)**: hours and achievements, and a wall with a pixel for every game in the library.
- **[Music](https://denyspiven.github.io/Inventory/music/)**: my favourite songs as records in their sleeves.
- **[Wishlist](https://denyspiven.github.io/Inventory/wishlist/)**: presents and things to do together.

Movies, books and board games follow public Telegram channels. New posts, new seasons and the sheet are checked once a week; ratings of the older books and board games and play counts of the songs once a month.

Every section has its own page, but the menu swaps them in place (`js/main.js`), without reloading.

## Video games

- `data/videogames.json` holds the Steam library. A game counts as played when it has at least two achievements or a hundred hours, because many games were only left running. `mine` corrects the guess: `"<app id>": true` or `false`.
- `scripts/steam.mjs` refreshes it. Hours come from the Steam Web API when the `STEAM_KEY` secret is set, or from the Steam client when the script runs on my computer.
- `data/moregames.json` holds games from other platforms, added by hand: `platform` is `ps5` or `bnet`, `hours` is 0 when it was less than one, `last` can be a day, a month or a year. `steam` is the same game on Steam and `product` is its PlayStation Store id; one of them gives the cover, or `image` holds its address.
- `scripts/moregames.mjs` takes covers and review scores of these games from the Steam store.
- A game found on several platforms is shown once, with the hours added up.

## Music

- `node scripts/music.mjs "<folder>"` adds new songs from a folder of `Artist - Title.mp3` files and drops the removed ones. Subfolders are never read and no full songs are published.
- Without a folder it refreshes the addresses of the previews, and with `FULL=1` also covers and play counts from YouTube Music. Years come from MusicBrainz.
- A record plays an official half-minute preview from Apple Music under the mouse or when it is opened. The files stay on their servers, except for a short excerpt in `music/previews/` of a song that has no preview anywhere; `apple` holds the id of the song there, `null` means it has no preview. `deezer` fills some of the gaps, and the rest play in a YouTube player over the sleeve or inside the card.
- In `data/music.json`, `query` searches for a song under another name and `skip` marks one that YouTube Music does not have. Files listed in `hidden` stay off the site.

## Books and board games

- `data/books.json` and `data/games.json` hold everything the sections show, including the channel and the last imported post.
- A book post is `Title - Author`; text after an empty line becomes my note. In a list, `-` is a book still to read, and it moves to the shelf when the post is edited to `+`.
- A board game post needs a BoardGameGeek link or a `Жанр:` line. Which games are owned, played or wanted is read from the colours of a Google Sheet (green is yes, red is no); this script never writes to it and finds the columns by their titles. New games are added to the sheet once a week by an Apps Script inside it. Prices in hryvnias come from the same sheet. A game without a BoardGameGeek page keeps the photo from its post. The genre comes from the `Жанр:` line of the post. `aliases` in `data/games.json` links sheet titles that are spelled differently. A game added by hand with `wishOnly` appears only on the wishlist, and `boxes` lists the boxes of a game with many sets. `folk` marks folk and classic games such as chess or charades: they have their own block under the main list and count in the figures like any other game.
- `scripts/books.mjs` uses Goodreads, `scripts/games.mjs` uses BoardGameGeek. Neither needs a key. They load details only for new entries; `FULL=1` refreshes everything.

## Movies

### Adding a title

New posts of a public Telegram channel (set in `data/telegram.json`) are imported once a week. A post is simply a title, as in `Severance (1-2 seasons)` or `Розрив (1-2 сезони)`; in a list, `+` means seen without a date and `-` means planned. A ❤ or ⭐ next to a title marks a favourite and `9/10` sets my rating; both shape the Top 100. Titles that could not be matched with certainty are collected in a GitHub issue.

To add or fix something by hand, edit [`data/log.txt`](data/log.txt) and commit. The site rebuilds itself in a few minutes.

```
# 2026-12-16
Interstellar (2014)
Severance (2022) S1-2 *
> A note in English || Нотатка українською
```

Use the original or English title and the release year. The full syntax (partial seasons, favourites, own ratings, plans) is described at the top of the file. If the wrong movie is found, add its IMDb id: `Circle (2015) tt3118452`.

### How it works

- `data/log.txt` is the source of truth, edited by hand.
- `scripts/channel.mjs` reads a public Telegram channel, shared by all sections.
- `scripts/import-telegram.mjs` appends new channel posts to the log.
- `scripts/build.mjs` matches titles to IMDb and collects ratings, genres, episode dates, Ukrainian titles and sequels. It needs no API keys.
- `data/matches.json` remembers each match, so it never changes by itself.
- `data/overrides.json` fixes individual titles by IMDb id: `uk`, `en`, `runtime`, `ignoreSeasons`, `skip` (hide a sequel), `next` (ids of sequels Wikidata does not link).
- `data/recommendations.json` lists suggestions for the Recommendations tab, with titles in three languages and a reason. A title disappears from the tab once it is in the log. Ticked titles are copied as text with their IMDb ids.
- `data/top.json` adds about 1,000 best rated movies, 300 series, more movies of famous actors, everything with the actors listed in `EVERYTHING` and all cartoons of Pixar, DreamWorks and Disney to the same tab, all released since 1980. Documentaries and Russian titles are left out. `scripts/top.mjs` rebuilds it once a month; the numbers, actors and studios are at its top. `"skip": true` in `data/overrides.json` hides a title for good.
- `data/telegram.json` holds the channel and the last imported post.
- `data/library.json` is generated and is the only data file the site loads.
- A GitHub Action imports new posts and rebuilds the library once a week and after each push, so new seasons appear without any work. The New tab separates seasons that are fully out from those still airing, by the episode dates in `data/library.json` and today's date. Every block there is sorted by IMDb rating; `expected` in `data/overrides.json` places a title that has no rating yet. On the first Monday of a month, or when started by hand with `full`, it also refreshes all books, board games and songs.

## Development

Plain HTML, CSS and JavaScript, no dependencies.

```bash
node scripts/build.mjs
python3 -m http.server 4173
```

Information courtesy of IMDb (https://www.imdb.com). Used with permission. Ratings and posters come from IMDb and Cinemeta, Ukrainian titles and sequels from Wikidata. Posters belong to their owners.

## Wishlist

- `node scripts/wishlist.mjs` writes `.local/wishlist/site.json` into `data/wishlist.json`. The Board games filter of the wishlist shows the wanted board games from `data/games.json`. Ticked wishes are kept in the browser and copied as text with price and link.
