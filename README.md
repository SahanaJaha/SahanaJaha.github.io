# sahanajaha.github.io

My personal website: research, courses, poetry, a reading log, a reading blog and a few small games.
Live at **https://sahanajaha.github.io**.

It's a plain static site: hand-written HTML, CSS and JavaScript, with no build step and no framework.
GitHub Pages serves the `master` branch as it is, so pushing to `master` publishes the site
(it usually takes a minute or two to go live).

## Pages

| Page | File | What it is |
| --- | --- | --- |
| Home | `index.html` | About me, research interests, the nightstand and today's song |
| Research | `research.html` | Projects and papers |
| Side-Quests | `side-quests.html` | Academic side projects |
| Courses | `courses.html` | Courses taken, with study guides and notes from `resources/` |
| Poetry | `poetry.html` | Poems, from `data/poems.json` |
| Desk (menu) | [`/daily-rituals/`](https://sahanajaha.github.io/daily-rituals/) | Private planner dashboard, its own repo `daily-rituals`. Visitors see a "private room" notice |
| Writing Desk | `writing-desk.html` | Typewriter, drafts and scrolls. Off the menu; reached from the Poetry page |
| Library | `library.html` | Reading log, shelves, marginalia, reviews and visitor recommendations |
| Reading statistics | `reading-stats.html` | Monthly goal, started/finished timeline and page-count grid, worked out from `data/books.json` |
| Blog | `thoughts.html` | Reading blog about papers, written in LaTeX in `blog/` |
| Listening | `listening.html` | Spotify listening history |
| Play | `automata.html`, `play-*.html` | Small browser games |
| Contact | `contact.html` | How to reach me |
| Reader | `viewer.html` | In-site PDF viewer |

## Layout

```
assets/
  css/style.css     every style on the site
  js/site.js        shared navigation, theme (time of day) and page chrome
  js/shelf.js       the Library, the nightstand and the bookshelf above every footer
  js/desk.js        the Writing Desk
  js/thoughts.js    reads blog/blog.tex and renders it (KaTeX for maths)
  js/…              one file per other page or game
data/               JSON the pages read (books, poems, drafts, courses, Spotify)
blog/blog.tex       the Blog's introduction, papers and list of posts, in LaTeX
blog/posts/         one LaTeX file per blog post
resources/          course files shown on the Courses page (see resources/README.md)
scripts/            automation (below)
.github/workflows/  GitHub Actions jobs
```

## Updating content

- **Blog:** copy `blog/posts/template.tex`, write the post, list it at the end of `blog/blog.tex` with
  `\input{posts/its-name}`, and push. Papers in the carousel are `paper` blocks in `blog/blog.tex`.
  Posts marked `\draft` only show at `thoughts.html?drafts`.
- **Course resources:** drop files into `resources/<COURSECODE>/` and push. The *Index course resources* workflow
  rebuilds `data/resources.json` automatically.
- **Library and Writing Desk:** managed from a Telegram bot (`scripts/recommendations.gs`, a Google Apps Script).
  It adds books, moves them between shelves, saves quotes and reviews (with editing, deleting and spoiler hiding),
  and puts drafts on the desk. It commits straight to `data/books.json` and `data/desk.json`.
  After editing the script, paste it into Apps Script and deploy a new version. Send `/help` to the bot for the commands.
- **Poems:** edit `data/poems.json`.
- **Spotify:** updated automatically twice an hour by the *Spotify song of the day* workflow.

Styles and scripts are linked with a version (`style.css?v=52`). Bump it in every HTML file when you change
the file, so browsers fetch the new copy.

## Automation

| Piece | Where it runs | What it does |
| --- | --- | --- |
| `.github/workflows/spotify.yml` + `scripts/spotify_update.py` | GitHub Actions | Pulls recent plays into `data/spotify*.json` |
| `scripts/spotify_auth.py` | My Mac, once | Spotify sign-in; stores the tokens as repo secrets |
| `.github/workflows/resources.yml` + `scripts/build_resources.py` | GitHub Actions | Indexes `resources/` into `data/resources.json` |
| `scripts/recommendations.gs` | Google Apps Script | Telegram bot and the visitor recommendation form |
| `scripts/telegram-relay.js` | Cloudflare Worker (optional) | Instant Telegram replies instead of once a minute |
| `scripts/log_book.py` | Not in use | Older way to log a book from a GitHub issue (its workflow was removed) |

Tokens (Telegram, GitHub, Spotify) live in Apps Script properties and GitHub secrets, never in this repo.

## Running it locally

Any static server works. From this folder:

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765. Opening the HTML files directly won't work, because the pages `fetch` their data.
