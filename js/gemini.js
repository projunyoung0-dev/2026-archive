/*!
 * 2026 Archive — gemini.js
 * A tiny, dependency-free client for the Google Gemini API (generativelanguage.googleapis.com).
 * The visitor brings their own free AI Studio API key; it is sent only to Google, only from this tab.
 *
 * Pure request/response helpers are exported for unit tests; the network functions take `fetchImpl`
 * so tests can inject a fake fetch.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GeminiClient = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const BASE = "https://generativelanguage.googleapis.com/v1beta";

  // ---------------------------------------------------------------- URLs

  function modelsUrl() {
    return `${BASE}/models?pageSize=1000`;
  }

  function methodUrl(model, method, query) {
    const name = model.startsWith("models/") ? model : `models/${model}`;
    return `${BASE}/${name}:${method}${query ? `?${query}` : ""}`;
  }

  function generateUrl(model) {
    return methodUrl(model, "generateContent");
  }

  function streamUrl(model) {
    return methodUrl(model, "streamGenerateContent", "alt=sse");
  }

  function headers(apiKey) {
    return {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    };
  }

  // ---------------------------------------------------------------- models

  const NON_TEXT = /embed|imagen|image|veo|aqa|tts|native-audio|audio|live/i;

  /**
   * Turn GET /v1beta/models into a friendly list.
   * Keeps models that support generateContent and look like text generation models.
   */
  function parseModelsResponse(json) {
    const list = (json && json.models) || [];
    const out = [];
    for (const m of list) {
      const methods = m.supportedGenerationMethods || [];
      if (!methods.includes("generateContent")) continue;
      const name = (m.name || "").replace(/^models\//, "");
      if (!name || NON_TEXT.test(name)) continue;
      out.push({
        name,
        displayName: m.displayName || name,
        description: m.description || "",
        inputTokenLimit: m.inputTokenLimit || null,
      });
    }
    const rank = (m) => {
      const n = m.name.toLowerCase();
      let score = 50;
      if (n.includes("flash") && !n.includes("lite")) score = 0;
      else if (n.includes("flash")) score = 10;
      else if (n.includes("pro")) score = 20;
      if (/latest/.test(n)) score -= 3;
      if (/preview|exp|experimental/.test(n)) score += 3;
      return score;
    };
    out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return out;
  }

  function pickDefaultModel(models) {
    return models.length ? models[0].name : null;
  }

  // ---------------------------------------------------------------- prompts

  const STORY_SYSTEM = [
    "You are the archivist of a one-person software studio called Mujeok Notes.",
    "You write a short, warm, honest year-in-review of 2026 from the JSON facts the user sends.",
    "Rules:",
    "- Use ONLY facts in the JSON. Never invent projects, numbers, dates or events.",
    "- Do not flatter or exaggerate. Specific, plain sentences beat slogans.",
    "- The story is about shipping in public: the GitHub account was opened on 2026-12-22 and everything happened in ten December days.",
    "- Write in English, second person is NOT needed; write as the archive speaking about 'you' (the builder) or in first person plural — pick 'you'.",
    "- Return JSON only, matching the schema.",
  ].join("\n");

  function buildStoryPrompt(data) {
    return [
      "Here is my verified 2026 archive (JSON, real data fetched on 2026-12-31 from GitHub and dev.to public APIs):",
      "",
      JSON.stringify(data),
      "",
      "Write the archive entry for 2026.",
      "- headline: at most 8 words.",
      "- one_liner: one sentence a stranger would remember.",
      "- chapters: 4 to 5 chapters, in chronological order, each anchored to a real date or date range from the data (day = short label like 'Dec 22 – 23'). Tell the story of the ten December days: what was built, why the sequence is interesting, what changed.",
      "- numbers_that_matter: 3 to 5 entries, each a real number from the data with a short label (value like '15' or '78', not a sentence).",
      "- looking_ahead: 2 to 3 concrete, modest goals for 2027 that grow directly out of the facts (no hype).",
    ].join("\n");
  }

  function buildStorySchema() {
    return {
      type: "OBJECT",
      properties: {
        headline: { type: "STRING" },
        one_liner: { type: "STRING" },
        chapters: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              day: { type: "STRING" },
              title: { type: "STRING" },
              body: { type: "STRING" },
            },
            required: ["day", "title", "body"],
            propertyOrdering: ["day", "title", "body"],
          },
        },
        numbers_that_matter: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              value: { type: "STRING" },
              label: { type: "STRING" },
            },
            required: ["value", "label"],
            propertyOrdering: ["value", "label"],
          },
        },
        looking_ahead: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["headline", "one_liner", "chapters", "numbers_that_matter", "looking_ahead"],
      propertyOrdering: ["headline", "one_liner", "chapters", "numbers_that_matter", "looking_ahead"],
    };
  }

  function buildStoryRequest(compactData) {
    return {
      systemInstruction: { parts: [{ text: STORY_SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: buildStoryPrompt(compactData) }] }],
      generationConfig: {
        temperature: 0.8,
        responseMimeType: "application/json",
        responseSchema: buildStorySchema(),
      },
    };
  }

  function buildAskRequest(compactData, question) {
    return {
      systemInstruction: {
        parts: [
          {
            text:
              "You answer questions about a builder's 2026 archive using ONLY the JSON facts provided. " +
              "If the facts do not contain the answer, say so plainly. Be brief (2-4 sentences), concrete and friendly. " +
              "Reply in the same language as the question. Plain text, no markdown headings.",
          },
        ],
      },
      contents: [
        {
          role: "user",
          parts: [
            { text: "My 2026 archive (JSON):\n" + JSON.stringify(compactData) },
            { text: "Question: " + question },
          ],
        },
      ],
      generationConfig: { temperature: 0.4, maxOutputTokens: 400 },
    };
  }

  // ---------------------------------------------------------------- responses

  function parseGenerateResponse(json) {
    const cand = json && json.candidates && json.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const text = parts.map((p) => p.text || "").join("");
    return {
      text,
      finishReason: (cand && cand.finishReason) || null,
      usage: json && json.usageMetadata ? {
        promptTokens: json.usageMetadata.promptTokenCount || 0,
        outputTokens: json.usageMetadata.candidatesTokenCount || 0,
        totalTokens: json.usageMetadata.totalTokenCount || 0,
      } : null,
      model: (json && json.modelVersion) || null,
    };
  }

  /** Pull a JSON object out of a model reply, tolerating accidental code fences. */
  function extractJson(text) {
    if (typeof text !== "string") return null;
    const trimmed = text.trim();
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      /* fall through */
    }
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch (_) {
        /* fall through */
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch (_) {
        /* fall through */
      }
    }
    return null;
  }

  /** Parse an SSE buffer; returns { events: [json...], rest: leftover text }. */
  function parseSseBuffer(buffer) {
    const events = [];
    const chunks = buffer.split(/\r?\n\r?\n/);
    const rest = chunks.pop();
    for (const chunk of chunks) {
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          events.push(JSON.parse(payload));
        } catch (_) {
          /* ignore malformed event */
        }
      }
    }
    return { events, rest };
  }

  function textFromStreamEvent(ev) {
    const cand = ev && ev.candidates && ev.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    return parts.map((p) => p.text || "").join("");
  }

  function describeError(status, body) {
    const err = (body && body.error) || {};
    const message = err.message || (typeof body === "string" ? body.slice(0, 200) : "Unknown error");
    if (status === 400 && /API key not valid/i.test(message)) {
      return "Google says this API key is not valid. Copy it again from aistudio.google.com/apikey.";
    }
    if (status === 400) return `The request was rejected (400): ${message}`;
    if (status === 401 || status === 403) {
      return "Google refused the key (401/403). Make sure it is an AI Studio API key with the Generative Language API enabled.";
    }
    if (status === 404) return "That model is not available for this key (404). Pick another model from the list.";
    if (status === 429) return "Rate limit reached (429). Wait a minute and try again — AI Studio's free tier has per-minute limits.";
    if (status >= 500) return `Google's API had a problem (${status}). Try again in a moment.`;
    return `Gemini API error (${status}): ${message}`;
  }

  // ---------------------------------------------------------------- network

  async function requestJson(url, options, fetchImpl) {
    const f = fetchImpl || fetch;
    const res = await f(url, options);
    let body = null;
    try {
      body = await res.json();
    } catch (_) {
      body = null;
    }
    if (!res.ok) {
      const e = new Error(describeError(res.status, body));
      e.status = res.status;
      e.body = body;
      throw e;
    }
    return body;
  }

  async function listModels(apiKey, fetchImpl) {
    const json = await requestJson(modelsUrl(), { method: "GET", headers: headers(apiKey) }, fetchImpl);
    return parseModelsResponse(json);
  }

  async function generateStory(apiKey, model, compactData, fetchImpl) {
    const json = await requestJson(
      generateUrl(model),
      { method: "POST", headers: headers(apiKey), body: JSON.stringify(buildStoryRequest(compactData)) },
      fetchImpl
    );
    const parsed = parseGenerateResponse(json);
    const story = extractJson(parsed.text);
    if (!story) {
      const e = new Error("Gemini answered, but not with the JSON story the schema asked for. Try again or pick another model.");
      e.raw = parsed.text;
      throw e;
    }
    return { story, usage: parsed.usage, model: parsed.model || model, finishReason: parsed.finishReason };
  }

  /**
   * Stream an answer to a question about the archive.
   * Calls onText(fullTextSoFar) as chunks arrive and resolves with the full text.
   */
  async function askArchive(apiKey, model, compactData, question, onText, fetchImpl, signal) {
    const f = fetchImpl || fetch;
    const res = await f(streamUrl(model), {
      method: "POST",
      headers: headers(apiKey),
      body: JSON.stringify(buildAskRequest(compactData, question)),
      signal,
    });
    if (!res.ok) {
      let body = null;
      try {
        body = await res.json();
      } catch (_) {
        /* ignore */
      }
      const e = new Error(describeError(res.status, body));
      e.status = res.status;
      throw e;
    }
    let full = "";
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, rest } = parseSseBuffer(buffer);
        buffer = rest;
        for (const ev of events) {
          // Some events carry a promptFeedback block instead of candidates; ignore those.
          const piece = textFromStreamEvent(ev);
          if (piece) {
            full += piece;
            if (onText) onText(full);
          }
        }
      }
      // A final event may arrive without a trailing blank line.
      if (buffer.trim()) {
        const { events } = parseSseBuffer(buffer + "\n\n");
        for (const ev of events) {
          const piece = textFromStreamEvent(ev);
          if (piece) {
            full += piece;
            if (onText) onText(full);
          }
        }
      }
    } else {
      // Fallback: the whole JSON body at once.
      const json = await res.json();
      const events = Array.isArray(json) ? json : [json];
      for (const ev of events) full += textFromStreamEvent(ev);
      if (onText) onText(full);
    }
    return full;
  }

  return {
    BASE,
    modelsUrl,
    generateUrl,
    streamUrl,
    headers,
    parseModelsResponse,
    pickDefaultModel,
    STORY_SYSTEM,
    buildStoryPrompt,
    buildStorySchema,
    buildStoryRequest,
    buildAskRequest,
    parseGenerateResponse,
    extractJson,
    parseSseBuffer,
    textFromStreamEvent,
    describeError,
    listModels,
    generateStory,
    askArchive,
  };
});
