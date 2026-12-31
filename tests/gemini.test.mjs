// Unit tests for js/gemini.js — no network: fetch is faked.  Run:  node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const G = require("../js/gemini.js");
const Core = require("../js/core.js");
const DATA = JSON.parse(readFileSync(path.join(here, "../data/archive-2026.json"), "utf8"));
const COMPACT = Core.compactForPrompt(DATA);

function jsonResponse(obj, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => obj };
}

test("URLs and headers: the key goes in a header, never in the URL", () => {
  assert.equal(G.modelsUrl(), "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000");
  assert.equal(G.generateUrl("gemini-x"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
  assert.equal(G.generateUrl("models/gemini-x"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
  assert.equal(G.streamUrl("gemini-x"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse");
  const h = G.headers("AIzaTEST");
  assert.equal(h["x-goog-api-key"], "AIzaTEST");
  assert.ok(!G.generateUrl("m").includes("key="));
});

test("parseModelsResponse keeps text models, drops embeddings/images, prefers flash", () => {
  const json = {
    models: [
      { name: "models/text-embedding-004", supportedGenerationMethods: ["embedContent"] },
      { name: "models/gemini-2.5-pro", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-2.5-flash-image-preview", supportedGenerationMethods: ["generateContent"] },
      { name: "models/imagen-4", supportedGenerationMethods: ["predict"] },
      { name: "models/gemini-2.5-flash-tts", supportedGenerationMethods: ["generateContent"] },
    ],
  };
  const list = G.parseModelsResponse(json);
  assert.deepEqual(list.map((m) => m.name), ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"]);
  assert.equal(G.pickDefaultModel(list), "gemini-2.5-flash");
  assert.deepEqual(G.parseModelsResponse({}), []);
});

test("buildStoryRequest: JSON schema, system instruction, the facts inside", () => {
  const req = G.buildStoryRequest(COMPACT);
  assert.equal(req.generationConfig.responseMimeType, "application/json");
  assert.equal(req.generationConfig.responseSchema.type, "OBJECT");
  assert.deepEqual(req.generationConfig.responseSchema.required, ["headline", "one_liner", "chapters", "numbers_that_matter", "looking_ahead"]);
  assert.equal(req.contents[0].role, "user");
  const prompt = req.contents[0].parts[0].text;
  assert.ok(prompt.includes('"total":78'), "the contribution total is in the prompt");
  assert.ok(prompt.includes("jeopsupyo"));
  assert.ok(prompt.includes("bytex"));
  assert.ok(req.systemInstruction.parts[0].text.includes("Use ONLY facts"));
});

test("buildAskRequest asks about the archive and keeps maxOutputTokens small", () => {
  const req = G.buildAskRequest(COMPACT, "What did I build on Dec 25?");
  assert.equal(req.contents[0].parts.length, 2);
  assert.match(req.contents[0].parts[1].text, /What did I build on Dec 25\?/);
  assert.ok(req.generationConfig.maxOutputTokens <= 400);
});

test("extractJson tolerates plain text, code fences and chatter", () => {
  assert.deepEqual(G.extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(G.extractJson('```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(G.extractJson('Here you go:\n{"a":3}\nDone.'), { a: 3 });
  assert.equal(G.extractJson("not json"), null);
  assert.equal(G.extractJson(null), null);
});

test("parseGenerateResponse reads text, usage and model", () => {
  const p = G.parseGenerateResponse({
    candidates: [{ content: { parts: [{ text: '{"x":1}' }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
    modelVersion: "gemini-2.5-flash",
  });
  assert.equal(p.text, '{"x":1}');
  assert.equal(p.usage.totalTokens, 15);
  assert.equal(p.model, "gemini-2.5-flash");
  assert.equal(p.finishReason, "STOP");
});

test("parseSseBuffer splits events and keeps the trailing partial chunk", () => {
  const chunk = 'data: {"a":1}\n\ndata: {"a":2}\n\ndata: {"a":3}';
  const r = G.parseSseBuffer(chunk);
  assert.equal(r.events.length, 2);
  assert.equal(r.rest, 'data: {"a":3}');
  const r2 = G.parseSseBuffer(r.rest + "\n\n");
  assert.equal(r2.events.length, 1);
  assert.equal(G.textFromStreamEvent({ candidates: [{ content: { parts: [{ text: "hi" }] } }] }), "hi");
  assert.equal(G.textFromStreamEvent({ promptFeedback: {} }), "");
});

test("describeError turns status codes into readable sentences", () => {
  assert.match(G.describeError(400, { error: { message: "API key not valid. Please pass a valid API key." } }), /not valid/);
  assert.match(G.describeError(429, {}), /Rate limit/);
  assert.match(G.describeError(403, {}), /refused the key/);
  assert.match(G.describeError(503, {}), /503/);
});

test("listModels + generateStory + askArchive against a fake fetch", async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url === G.modelsUrl()) {
      return jsonResponse({ models: [{ name: "models/gemini-test-flash", displayName: "Gemini Test Flash", supportedGenerationMethods: ["generateContent"] }] });
    }
    if (url.endsWith(":generateContent")) {
      assert.equal(opts.headers["x-goog-api-key"], "AIzaFAKE");
      const body = JSON.parse(opts.body);
      assert.equal(body.generationConfig.responseMimeType, "application/json");
      const story = {
        headline: "Ten days, archived",
        one_liner: "You built a year in ten days.",
        chapters: [{ day: "Dec 22", title: "First repo", body: "jeopsupyo." }],
        numbers_that_matter: [{ value: "15", label: "projects" }],
        looking_ahead: ["Keep shipping."],
      };
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: JSON.stringify(story) }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, totalTokenCount: 140 },
        modelVersion: "gemini-test-flash",
      });
    }
    if (url.includes("streamGenerateContent")) {
      const sse =
        'data: {"candidates":[{"content":{"parts":[{"text":"You built "}]}}]}\n\n' +
        'data: {"candidates":[{"content":{"parts":[{"text":"15 projects."}]}}]}\n\n';
      const enc = new TextEncoder();
      let i = 0;
      const stream = new ReadableStream({
        pull(controller) {
          if (i === 0) controller.enqueue(enc.encode(sse.slice(0, 30)));
          else if (i === 1) controller.enqueue(enc.encode(sse.slice(30)));
          else controller.close();
          i += 1;
        },
      });
      return { ok: true, status: 200, body: stream };
    }
    throw new Error("unexpected url " + url);
  };

  const models = await G.listModels("AIzaFAKE", fakeFetch);
  assert.equal(models[0].name, "gemini-test-flash");

  const res = await G.generateStory("AIzaFAKE", "gemini-test-flash", COMPACT, fakeFetch);
  assert.equal(res.story.headline, "Ten days, archived");
  assert.equal(res.usage.totalTokens, 140);
  assert.equal(res.model, "gemini-test-flash");
  assert.equal(calls[1].url, G.generateUrl("gemini-test-flash"));

  const seen = [];
  const full = await G.askArchive("AIzaFAKE", "gemini-test-flash", COMPACT, "How many projects?", (t) => seen.push(t), fakeFetch);
  assert.equal(full, "You built 15 projects.");
  assert.equal(seen[seen.length - 1], "You built 15 projects.");
});

test("generateStory throws a readable error on HTTP failure", async () => {
  const fakeFetch = async () => jsonResponse({ error: { message: "API key not valid." } }, 400);
  await assert.rejects(() => G.generateStory("bad", "gemini-x", COMPACT, fakeFetch), /not valid/);
});

test("generateStory throws when the model answers without JSON", async () => {
  const fakeFetch = async () => jsonResponse({ candidates: [{ content: { parts: [{ text: "Sorry, I cannot." }] } }] });
  await assert.rejects(() => G.generateStory("AIzaFAKE", "gemini-x", COMPACT, fakeFetch), /not with the JSON story/);
});
