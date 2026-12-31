# 2026 Archive — Mujeok Notes

**My 2026, in public.** A dependency-free static web app that turns my real 2026 GitHub and DEV record into an
interactive year-in-review — and lets **Google Gemini** read it back as a short, honest 2026 story.

Built for the **[DEV New Year Challenge](https://dev.to/challenges/new-year-2026-12-30)** — prompt
*Build Your 2026 Archive*, prize category ***Best Use of Google AI***.

![2026 Archive hero](screenshots/01-hero.png)

---

## What it is

On **December 22, 2026** I opened my GitHub account (`projunyoung0-dev`). In the ten days that followed I
published **15 original projects** plus one fork, made **78 contributions** on GitHub's graph (58 commits, 2 issues,
1 pull request), and wrote my first post on DEV. Everything in my 2026 happened in those ten days — so the archive
is built around them.

The page is one static `index.html` (HTML + CSS + vanilla JS, **zero dependencies, zero build step, zero external
requests** except the Gemini call you trigger yourself). Sections:

| Section | What it shows | Source |
|---|---|---|
| **Hero** | 15 projects (+1 fork) · 78 contributions · 10 active days · 58 commits · 1 first DEV post | GitHub + dev.to APIs |
| **The year** | The full 365-day 2026 contribution grid (53 weeks × 7 days), with a hover tooltip per day | GitHub GraphQL `contributionsCollection` |
| **The December sprint** | Ten day cards, Dec 22 → Dec 31. Each day shows its contributions and the repositories created that day; **click a day to filter the work list** | repos + commit timestamps |
| **The work** | 16 repository cards with an English one-liner written from each README, language bar (byte shares), commit count, licence, GitHub link and live-demo link. Filter by main language, sort, or filter by day | GitHub REST API |
| **What the numbers say** | Six computed insight cards (busiest day: Dec 26, 21 contributions; 10-day streak; golden hour 18:00 KST: 25 of 74 commits; 28 % after midnight; 28 % on weekends) + a 24-bar **commit clock** + **language mix** (HTML 36.1 %, Python 28.9 %, JavaScript 22.8 %, CSS 12.1 %) | commit timestamps, language bytes |
| **First words** | The first DEV post: *"Sentry showed my weather agent wasting 57.7% of its input tokens — and crashing on a city that doesn't exist"* (Dec 27, 2026, 7 min) | dev.to public API |
| **Read by Google Gemini** | Bring-your-own-key **Gemini** panel: generate the 2026 story (structured JSON: headline, one-liner, chapters, numbers that mattered, looking ahead) and **ask the archive** follow-up questions (streamed) | Gemini API (`generativelanguage.googleapis.com`) |

### What goes in it, and how I decided

- **Only verified, public data.** Everything comes from the GitHub REST + GraphQL APIs and the dev.to public API,
  fetched on **2026-12-31 (KST)** and checked into `data/archive-2026.json` with the raw API snapshots in
  `scripts/raw/` so anyone can re-run `scripts/build_archive.py` and compare.
- **Counts keep their definitions.** "78 contributions" is the GitHub contribution graph; "74 commits" in the
  commit clock is the author timestamps on the default branches of the 15 original repositories. Both are shown
  with their own labels instead of being merged.
- **The fork is listed but never counted.** `bytex` (Apache-2.0, C#) is a fork — it has a card with a badge and is
  excluded from all totals and from the language mix.
- **One-liners are editorial.** Two repos have no GitHub description and two have Korean descriptions, so each of
  the 16 cards has a short English line written from that repo's own README (method noted in `scripts/build_archive.py`).
- **Demo links were checked, not assumed.** All 13 live-demo URLs returned HTTP 200 on 2026-12-31.
- **No private data.** No emails, phone numbers, addresses, analytics or cookies. The only network request the page
  can make is the Gemini call the visitor starts with their own key.

---

## Google AI: how Gemini is used

![Gemini panel](screenshots/07-gemini-panel.png)

*The panel above is rendered in the end-to-end test against a **mocked** Gemini endpoint (the story text is a test
fixture) — see "Tests". With a real key the same code path calls Google.*

- **Direct REST calls, no SDK and no server.** `js/gemini.js` calls
  `https://generativelanguage.googleapis.com/v1beta` with the key in the `x-goog-api-key` header (never in a URL).
- **Bring your own key.** A free API key from [Google AI Studio](https://aistudio.google.com/apikey) is kept in
  `localStorage` in the visitor's browser and sent only to Google. *Forget* removes it. The app works without a
  key too — every section except the AI story is pure computation from the JSON.
- **Models are discovered, not hard-coded.** `GET /v1beta/models?pageSize=1000` → the app keeps models that support
  `generateContent`, drops embedding/image/audio models, and picks a Flash model by default (the selector lists
  every text model the key can use).
- **Story generation with structured output.** One `generateContent` call with a `systemInstruction`, the archive
  facts as JSON (about 5 KB — only what is on the page), and `generationConfig.responseMimeType = "application/json"`
  with a `responseSchema`: `{ headline, one_liner, chapters[{day,title,body}], numbers_that_matter[{value,label}],
  looking_ahead[] }`. The system prompt forbids inventing facts ("Use ONLY facts in the JSON"). The reply is
  validated and rendered; token usage and the model name are shown under the story.
- **Ask the archive (streaming).** `:streamGenerateContent?alt=sse` streams a grounded answer to a question about
  the archive; answers are limited to 400 output tokens and instructed to say so when the facts don't contain the
  answer.
- **Transparent and reproducible.** "See the exact request sent to Gemini" shows the full URL + JSON body;
  "Copy prompt" copies the prompt so anyone can run it by hand in Google AI Studio.
- **Readable errors.** 400 bad key, 401/403 refused key, 404 model, 429 free-tier rate limit and 5xx each map to a
  plain-language message in the status line; a malformed/non-JSON answer is reported instead of crashing.

---

## How I built it

1. **Collect** — `scripts/fetch_raw.sh` snapshots the public GitHub REST/GraphQL responses and the dev.to article
   into `scripts/raw/`.
2. **Build data** — `scripts/build_archive.py` merges the snapshots with the editorial one-liners and emits
   `data/archive-2026.json` (plus the same object as `data/archive-2026.js` so `index.html` also works from
   `file://`). It also pre-computes the commit-hour histogram so the UI and the tests share one answer.
3. **Core logic** — `js/core.js` holds pure functions: stats, heatmap layout (Sunday-first week columns),
   streaks, sprint days, language shares, prompt payload. It runs in the browser (`window.ArchiveCore`) and in Node
   (`require`).
4. **Gemini client** — `js/gemini.js`: URL builders, request/schema builders, response parsing (including SSE),
   error mapping, and the three network functions `listModels`, `generateStory`, `askArchive` (all accept an
   injectable `fetch`).
5. **UI** — `js/app.js` renders everything from the data, wires the sprint→work filter, the AI panel, keyboard
   focus states, `prefers-reduced-motion`, and a sticky section nav.

### Design choices

- **No framework, no fonts, no CDN.** One CSS file, three JS modules; `file://`-friendly; GitHub Pages ready.
- **Dark archive-room palette**: ink navy grid, amber "archive ink", teal/amber/blue/violet language colours that
  are reused consistently in card bars, the language bar and the legend.
- **Numbers carry their definitions** in captions and the footer "How the numbers were collected" block.
- **Accessibility**: semantic landmarks, skip link, focus-visible outlines, `aria-pressed` filter chips,
  `aria-live` status lines, labelled inputs, reduced-motion support, responsive down to 390 px with no horizontal
  scroll.
- **Honest limits** are written down in the page footer and here: contributions vs commits are different counts;
  the fork is excluded from totals; the Gemini story is only as good as the facts passed to it.

---

## Project structure

```
index.html                 the app (single page)
css/style.css              all styles, dark theme, responsive
js/core.js                 pure data → numbers logic (browser + Node)
js/gemini.js               dependency-free Gemini REST client (browser + Node)
js/app.js                  rendering + interactions + AI panel wiring
data/archive-2026.json     the archive dataset (37 KB, real data)
data/archive-2026.js       same data as a script for file:// use
scripts/fetch_raw.sh       refresh raw public API snapshots
scripts/build_archive.py   raw snapshots + curation → data/archive-2026.*
scripts/raw/*.json         the exact API snapshots fetched 2026-12-31 (KST)
tests/core.test.mjs        unit tests for js/core.js
tests/gemini.test.mjs      unit tests for js/gemini.js (fake fetch, no network)
tests/e2e.mjs              Playwright end-to-end test + screenshot script (mock Gemini route)
screenshots/               screenshots from the tests
```

## Run locally

```bash
# any static server, or just open the file
python3 -m http.server -d . 8000   # → http://localhost:8000/
# or: open index.html directly (data is also embedded in data/archive-2026.js)
```

Deploying: push this folder to a repository named `2026-archive` and enable GitHub Pages
(*Settings → Pages → Deploy from a branch → main → / (root)*). The app lives at
`https://projunyoung0-dev.github.io/2026-archive/`.

## Tests

```bash
node --test tests/core.test.mjs tests/gemini.test.mjs     # 22 unit tests, no network
npm i playwright && npx playwright install chromium-headless-shell
node tests/e2e.mjs          # end-to-end; add --screenshots to regenerate screenshots/
```

- **Unit (22/22)** — data totals (78 contributions, 10 active days, 16 repos), stats, language mix excluding the
  fork, 53×7 heatmap layout (Jan 1, 2026 lands on Thursday), sprint days, insight notes, prompt payload size and
  "no private identifiers"; Gemini URL/schema/parsing/SSE/error mapping with a fake `fetch`.
- **End-to-end** — loads `index.html` in headless Chromium (1440×900 and 390×844 mobile), checks hero numbers,
  heatmap cells (10 lit cells summing to 78), tooltip text, day filter (Dec 25 → 3 repos), language filter, sort,
  fork badge, 13 live links, 6 insight cards, 24 clock bars, writing card; then drives the **Gemini panel against a
  mocked endpoint** (route-intercepted): key save → model list → generated story (5 chapters, 4 numbers, 3 goals,
  token usage) → streamed Q&A → a 429 error path with a readable message and a re-enabled button. Asserts no
  unexpected console/page errors and no horizontal overflow on desktop or mobile.
- **What is not tested yet:** a live call to Google's real Gemini endpoint — the tests mock it, so no API key is
  needed in CI. The request body, schema and parser follow the Gemini REST API (`v1beta`) and are unit-tested.

## What is new (built during the entry period)

Everything in this repository. The DEV New Year Challenge entry period opened **2026-12-31 02:00 KST**; the first
data snapshot in this repository was written **2026-12-31 19:45 KST**, and everything here was built the same evening. No code, data file or text here comes from my earlier
projects (the Sentry challenge submission was not reused; the data snapshot is public API output fetched today).

## AI disclosure

This project was built with **AI assistance** (Anthropic Claude, via an AI assistant working under my direction;
all data is real and every claim was checked against public APIs). The application itself uses **Google Gemini**
at runtime for the story and Q&A features, with the visitor's own API key. See the disclosure in the submission
post.

## License

[MIT](LICENSE) © 2026 Mujeok Notes
