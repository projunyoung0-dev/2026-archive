// End-to-end check + screenshots.
//   npm i playwright && npx playwright install chromium-headless-shell
//   node tests/e2e.mjs
// The Gemini endpoint is mocked with page.route(): no API key and no network call to Google.
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import fs from "node:fs";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch (_) {
  ({ chromium } = require("/workspace/scratch/dny-tools/node_modules/playwright"));
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const pageUrl = pathToFileURL(path.join(root, "index.html")).href;
const shotDir = path.join(root, "screenshots");
fs.mkdirSync(shotDir, { recursive: true });
const updateShots = process.argv.includes("--screenshots");

const MOCK_MODELS = {
  models: [
    { name: "models/gemini-2.5-flash", displayName: "Gemini 2.5 Flash", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-2.5-pro", displayName: "Gemini 2.5 Pro", supportedGenerationMethods: ["generateContent"] },
    { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
  ],
};

const MOCK_STORY = {
  headline: "Ten days that became a year",
  one_liner: "You opened GitHub on December 22 and published a year's worth of work before the calendar turned.",
  chapters: [
    { day: "Dec 22 – 23", title: "The first commit", body: "A certificate-ranking site and a folk-tale arcade game opened the account. Two days, two very different ideas." },
    { day: "Dec 25", title: "Three in one day", body: "A booth arcade, an ASL practice tool and a hide-and-seek game all arrived on the same Friday." },
    { day: "Dec 26 – 27", title: "The busiest day", body: "December 26 carried 21 contributions. The next morning the first DEV post went live." },
    { day: "Dec 29 – 30", title: "Tools and trades", body: "Database memory scripts, a privacy explorer and a Stellar testnet receipt viewer rounded out the toolkit." },
    { day: "Dec 31", title: "A bot to close the year", body: "The last repository of 2026 was a battle.training controller — shipped hours before midnight." },
  ],
  numbers_that_matter: [
    { value: "15", label: "original projects" },
    { value: "78", label: "GitHub contributions" },
    { value: "10", label: "active days" },
    { value: "18:00", label: "golden hour (KST)" },
  ],
  looking_ahead: [
    "Keep the December pace at a humane size: one small project at a time.",
    "Give every live demo a short README note so visitors can try it in one click.",
    "Write more than one post — the first one took four days to arrive.",
  ],
};

function mockRoutes(handler) {
  return async (route) => {
    const url = route.request().url();
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "content-type, x-goog-api-key",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return handler(route, url, cors);
  };
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  });
  const errors = [];

  // ------------------------------------------------------------ desktop
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    colorScheme: "dark",
    locale: "en-US",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });

  let googleCalls = 0;
  await page.route("https://generativelanguage.googleapis.com/**", mockRoutes(async (route, url, cors) => {
    googleCalls += 1;
    assert.ok(!url.includes("key="), "key must not be in URL");
    if (url.includes(":streamGenerateContent")) {
      const chunks = [
        "On Dec 25 you created three repositories: ",
        "flick-or-flop, signback-iris5 and zombie-hide-seek.",
      ];
      const sse = chunks.map((t) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\n\n`).join("");
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: sse });
    }
    if (url.includes(":generateContent")) {
      const body = route.request().postDataJSON();
      assert.equal(body.generationConfig.responseMimeType, "application/json");
      assert.ok(body.contents[0].parts[0].text.includes('"total":78'));
      return route.fulfill({
        status: 200,
        headers: { ...cors, "content-type": "application/json" },
        body: JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(MOCK_STORY) }] }, finishReason: "STOP" }],
          usageMetadata: { promptTokenCount: 1830, candidatesTokenCount: 412, totalTokenCount: 2242 },
          modelVersion: "gemini-2.5-flash",
        }),
      });
    }
    if (url.includes("/models")) {
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(MOCK_MODELS) });
    }
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  }));

  await page.goto(pageUrl);
  await page.waitForFunction(() => document.querySelector('[data-stat="projects"]').textContent === "15");

  // hero numbers
  const stats = await page.evaluate(() => Object.fromEntries(
    Array.from(document.querySelectorAll("[data-stat]")).map((n) => [n.dataset.stat, n.textContent])
  ));
  assert.deepEqual(stats, { projects: "15", forks: "+1 fork", contributions: "78", activeDays: "10", commits: "58", posts: "1" });

  // heatmap: 53 columns x 7 rows, 10 lit cells summing to 78
  const heat = await page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll("#heatmap-grid .cell"));
    const lit = cells.filter((c) => c.classList.contains("lit"));
    return {
      total: cells.length,
      lit: lit.length,
      sum: lit.reduce((a, c) => a + Number(c.dataset.count), 0),
      firstLit: lit[0] && lit[0].dataset.date,
      lastLit: lit[lit.length - 1] && lit[lit.length - 1].dataset.date,
      months: Array.from(document.querySelectorAll("#heatmap-months span")).map((s) => s.textContent),
    };
  });
  assert.equal(heat.total, 53 * 7);
  assert.equal(heat.lit, 10);
  assert.equal(heat.sum, 78);
  assert.equal(heat.firstLit, "2026-12-22");
  assert.equal(heat.lastLit, "2026-12-31");
  assert.equal(heat.months.length, 12);
  assert.equal(heat.months[0], "Jan");
  assert.equal(heat.months[11], "Dec");

  // hover tooltip
  await page.hover('#heatmap-grid .cell[data-date="2026-12-26"]');
  const tip = await page.textContent("#heatmap-tip");
  assert.match(tip, /Sat, Dec 26, 2026 · 21 contributions/);

  // sprint: 10 day cards, click Dec 25 filters the work list
  assert.equal(await page.locator(".sprint-day").count(), 10);
  await page.click('.sprint-day[data-date="2026-12-25"]');
  assert.equal(await page.locator("#repo-grid .repo-card").count(), 3);
  assert.match(await page.textContent("#work-count"), /Showing 3 of 16 repositories · created Fri, Dec 25/);
  assert.equal(await page.locator('.sprint-day[data-date="2026-12-25"]').getAttribute("aria-pressed"), "true");
  await page.click("#clear-day");
  assert.equal(await page.locator("#repo-grid .repo-card").count(), 16);

  // language filter + sort
  await page.click('#lang-filters .chip[data-lang="Python"]');
  assert.equal(await page.locator("#repo-grid .repo-card").count(), 4);
  await page.click('#lang-filters .chip[data-lang="ALL"]');
  await page.selectOption("#sort-select", "az");
  const firstAz = await page.textContent("#repo-grid .repo-card .repo-name");
  assert.equal(firstAz.trim(), "anomapay-privacy-lens");
  await page.selectOption("#sort-select", "newest");
  const firstNewest = await page.textContent("#repo-grid .repo-card .repo-name");
  assert.equal(firstNewest.trim(), "swiftfox-armor-bot");

  // fork badge present, 13 live links
  assert.equal(await page.locator("#repo-grid .badge.fork").count(), 1);
  assert.equal(await page.locator("#repo-grid .repo-link.live").count(), 13);

  // insights: 6 cards, 24 clock bars, 4 language legend rows
  assert.equal(await page.locator("#insight-grid .insight").count(), 6);
  assert.equal(await page.locator("#commit-clock .clock-bar").count(), 24);
  assert.equal(await page.locator("#commit-clock .clock-bar.peak").count(), 1);
  assert.equal(await page.locator("#lang-legend li").count(), 4);

  // writing card
  assert.match(await page.textContent("#writing-list"), /Sentry showed my weather agent/);

  // ------------------------------------------------------------ screenshots (before AI)
  // The header is sticky; for tall element screenshots keep it out of the stitched image.
  await page.addStyleTag({ content: ".site-header{position:static !important}" });
  if (updateShots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(shotDir, "01-hero.png") });
    await page.locator("#year").scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    await page.locator("#year").screenshot({ path: path.join(shotDir, "02-year-heatmap.png") });
    await page.locator("#sprint").screenshot({ path: path.join(shotDir, "03-december-sprint.png") });
    await page.locator("#work").screenshot({ path: path.join(shotDir, "04-work.png") });
    await page.locator("#insights").screenshot({ path: path.join(shotDir, "05-insights.png") });
    await page.locator("#writing").screenshot({ path: path.join(shotDir, "06-writing.png") });
  }

  // ------------------------------------------------------------ Gemini flow (mocked endpoint)
  assert.equal(await page.isDisabled("#generate-story"), true);
  await page.fill("#gemini-key", "AIzaFAKEKEYFORLOCALTEST1234567890");
  await page.click("#save-key");
  await page.waitForFunction(() => document.querySelectorAll("#gemini-model option").length === 2);
  assert.equal(await page.inputValue("#gemini-model"), "gemini-2.5-flash");
  assert.match(await page.textContent("#ai-status"), /2 Gemini models available/);
  assert.equal(await page.isDisabled("#generate-story"), false);

  await page.click("#generate-story");
  await page.waitForSelector("#story:not([hidden])");
  const storyText = await page.textContent("#story");
  assert.match(storyText, /Ten days that became a year/);
  assert.equal(await page.locator("#story .chapter").count(), 5);
  assert.equal(await page.locator("#story .num").count(), 4);
  assert.equal(await page.locator("#story .story-ahead li").count(), 3);
  assert.match(storyText, /Generated live by gemini-2\.5-flash · Google Gemini API · 2242 tokens/);
  assert.equal(await page.isVisible("#ask-panel"), true);
  assert.equal(googleCalls, 2); // listModels + generateContent

  // follow-up question, streamed
  await page.fill("#ask-input", "What did I build on Dec 25?");
  await page.click("#ask-btn");
  await page.waitForFunction(() => {
    const a = document.querySelector("#ask-log .qa-a");
    return a && !a.classList.contains("pending") && a.textContent.length > 0;
  });
  assert.equal(await page.textContent("#ask-log .qa-a"), "On Dec 25 you created three repositories: flick-or-flop, signback-iris5 and zombie-hide-seek.");
  assert.equal(googleCalls, 3);

  // error path: 429 on generate → readable message, button usable again
  await page.unroute("https://generativelanguage.googleapis.com/**");
  await page.route("https://generativelanguage.googleapis.com/**", mockRoutes(async (route) =>
    route.fulfill({ status: 429, headers: { "Access-Control-Allow-Origin": "*", "content-type": "application/json" }, body: JSON.stringify({ error: { message: "Resource exhausted" } }) })
  ));
  await page.click("#generate-story");
  await page.waitForFunction(() => document.querySelector("#ai-status").classList.contains("err"));
  assert.match(await page.textContent("#ai-status"), /Rate limit reached/);
  assert.equal(await page.isDisabled("#generate-story"), false);

  // restore mock for the screenshot state
  await page.unroute("https://generativelanguage.googleapis.com/**");
  const page2 = await context.newPage();
  page2.on("pageerror", (e) => errors.push("pageerror2: " + e.message));
  await page2.route("https://generativelanguage.googleapis.com/**", mockRoutes(async (route, url, cors) => {
    if (url.includes(":streamGenerateContent")) {
      const sse = "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: "On Dec 25 you created three repositories: flick-or-flop, signback-iris5 and zombie-hide-seek." }] } }] }) + "\n\n";
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: sse });
    }
    if (url.includes(":generateContent")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(MOCK_STORY) }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1830, candidatesTokenCount: 412, totalTokenCount: 2242 },
      modelVersion: "gemini-2.5-flash",
    }) });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(MOCK_MODELS) });
  }));
  await page2.goto(pageUrl);
  await page2.addStyleTag({ content: ".site-header{position:static !important}" });
  await page2.waitForFunction(() => document.querySelector('[data-stat="projects"]').textContent === "15");
  await page2.fill("#gemini-key", "AIzaFAKEKEYFORLOCALTEST1234567890");
  await page2.click("#save-key");
  await page2.waitForFunction(() => document.querySelectorAll("#gemini-model option").length === 2);
  await page2.click("#generate-story");
  await page2.waitForSelector("#story:not([hidden])");
  await page2.fill("#ask-input", "What did I build on Dec 25?");
  await page2.click("#ask-btn");
  await page2.waitForFunction(() => {
    const a = document.querySelector("#ask-log .qa-a");
    return a && !a.classList.contains("pending") && a.textContent.length > 0;
  });
  if (updateShots) {
    await page2.locator("#ai").scrollIntoViewIfNeeded();
    await page2.waitForTimeout(150);
    await page2.locator("#ai").screenshot({ path: path.join(shotDir, "07-gemini-panel.png") });
    await page2.evaluate(() => window.scrollTo(0, 0));
    await page2.screenshot({ path: path.join(shotDir, "08-fullpage.png"), fullPage: true });
  }
  await page2.close();

  // ------------------------------------------------------------ desktop overflow check
  const overflowDesktop = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflowDesktop <= 1, "desktop horizontal overflow: " + overflowDesktop + "px");

  // ------------------------------------------------------------ mobile
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    colorScheme: "dark",
    locale: "en-US",
    userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36",
  });
  const mpage = await mctx.newPage();
  mpage.on("pageerror", (e) => errors.push("mobile pageerror: " + e.message));
  mpage.on("console", (m) => { if (m.type() === "error") errors.push("mobile console: " + m.text()); });
  await mctx.route("https://generativelanguage.googleapis.com/**", mockRoutes(async (route, url, cors) => {
    if (url.includes(":generateContent")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(MOCK_STORY) }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1830, candidatesTokenCount: 412, totalTokenCount: 2242 },
      modelVersion: "gemini-2.5-flash",
    }) });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(MOCK_MODELS) });
  }));
  await mpage.goto(pageUrl);
  await mpage.addStyleTag({ content: ".site-header{position:static !important}" });
  await mpage.waitForFunction(() => document.querySelector('[data-stat="projects"]').textContent === "15");
  const overflowMobile = await mpage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflowMobile <= 1, "mobile horizontal overflow: " + overflowMobile + "px");
  assert.equal(await mpage.locator(".sprint-day").count(), 10);
  // mobile: sprint card tap filters
  await mpage.click('.sprint-day[data-date="2026-12-22"]');
  assert.equal(await mpage.locator("#repo-grid .repo-card").count(), 1);
  await mpage.click("#clear-day");
  if (updateShots) {
    await mpage.evaluate(() => window.scrollTo(0, 0));
    await mpage.waitForTimeout(120);
    await mpage.screenshot({ path: path.join(shotDir, "09-mobile-hero.png") });
    await mpage.locator("#sprint").scrollIntoViewIfNeeded();
    await mpage.locator("#sprint").screenshot({ path: path.join(shotDir, "10-mobile-sprint.png") });
  }
  await mctx.close();

  await context.close();
  await browser.close();

  // The only console error allowed is Chrome logging the intentional 429 from the error-path test.
  const unexpected = errors.filter((e) => !/429 \(Too Many Requests\)/.test(e));
  assert.deepEqual(unexpected, [], "page errors: " + unexpected.join(" | "));
  assert.equal(errors.length, 1, "expected exactly one console line (the mocked 429), got: " + errors.join(" | "));

  console.log("E2E OK — desktop + mobile, Gemini flow mocked (" + googleCalls + " intercepted calls), screenshots " + (updateShots ? "written to " + shotDir : "skipped"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
