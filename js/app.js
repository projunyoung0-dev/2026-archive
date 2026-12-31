/*!
 * 2026 Archive — app.js
 * Renders data/archive-2026.json into the page and wires the Gemini panel.
 */
(function () {
  "use strict";

  var Core = window.ArchiveCore;
  var Gemini = window.GeminiClient;

  var CONFIG = {
    dataUrl: "data/archive-2026.json",
    repoUrl: "https://github.com/projunyoung0-dev/2026-archive",
    keyStorage: "archive2026.gemini.key",
    modelStorage: "archive2026.gemini.model",
  };

  var DATA = null;
  var STATS = null;
  var COMPACT = null;
  var state = { lang: "ALL", day: null, sort: "newest" };
  var models = [];
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------- tiny DOM helpers

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "style") node.setAttribute("style", v);
        else if (k.indexOf("on") === 0 && typeof v === "function") node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? "" : String(v));
      });
    }
    if (children !== undefined && children !== null) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined) return;
        node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      });
    }
    return node;
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  function animateNumber(node, target, duration) {
    if (reducedMotion || duration === 0) { node.textContent = Core.fmtNumber(target); return; }
    var start = null;
    var total = duration || 900;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / total);
      var eased = 1 - Math.pow(1 - p, 3);
      node.textContent = Core.fmtNumber(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------- reveal on scroll

  var revealObserver = null;
  function observeReveals(root) {
    var nodes = $$(".reveal:not(.in)", root || document);
    if (!("IntersectionObserver" in window) || reducedMotion) {
      nodes.forEach(function (n) { n.classList.add("in"); });
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            revealObserver.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    }
    nodes.forEach(function (n) { revealObserver.observe(n); });
  }

  // ------------------------------------------------------------- hero

  function renderHero() {
    $$("[data-stat]").forEach(function (node) {
      var key = node.getAttribute("data-stat");
      if (key === "projects") animateNumber(node, STATS.projects);
      else if (key === "contributions") animateNumber(node, STATS.contributions);
      else if (key === "activeDays") animateNumber(node, STATS.activeDays);
      else if (key === "commits") animateNumber(node, STATS.commits);
      else if (key === "posts") animateNumber(node, STATS.posts);
    });
    var forkSub = $('[data-stat="forks"]');
    if (forkSub) forkSub.textContent = "+" + STATS.forks + " fork";
    var lede = $("#lede-projects");
    if (lede) lede.textContent = String(STATS.projects);
    var meta = $("#hero-meta");
    if (meta) {
      var g = DATA.meta.generated_at.slice(0, 10);
      meta.textContent = "Data fetched " + g + " · GitHub + dev.to public APIs · Asia/Seoul";
    }
  }

  // ------------------------------------------------------------- heatmap

  function renderHeatmap() {
    var days = DATA.contributions.days;
    var hm = Core.buildHeatmap(days);
    var grid = $("#heatmap-grid");
    var months = $("#heatmap-months");
    var tip = $("#heatmap-tip");
    var panel = grid.closest(".heatmap-panel");
    var max = days.reduce(function (m, d) { return Math.max(m, d.count); }, 0);

    document.documentElement.style.setProperty("--cols", String(hm.weeks.length));
    months.style.setProperty("--cols", String(hm.weeks.length));
    months.innerHTML = "";
    hm.monthLabels.forEach(function (m) {
      months.appendChild(el("span", { text: m.label, style: "grid-column:" + (m.col + 1) }));
    });

    grid.innerHTML = "";
    grid.style.gridTemplateColumns = "repeat(" + hm.weeks.length + ", 12px)";
    var frag = document.createDocumentFragment();
    hm.weeks.forEach(function (week) {
      week.forEach(function (day) {
        if (!day) { frag.appendChild(el("i", { class: "cell blank" })); return; }
        var lvl = Core.heatLevel(day.count, max);
        var cell = el("i", {
          class: "cell lv" + lvl + (day.count ? " lit" : ""),
          "data-date": day.date,
          "data-count": day.count,
          "aria-label": day.date + ": " + day.count + " contributions",
        });
        frag.appendChild(cell);
      });
    });
    grid.appendChild(frag);

    function showTip(evt) {
      var cell = evt.target.closest ? evt.target.closest(".cell") : null;
      if (!cell || cell.classList.contains("blank") || !cell.hasAttribute("data-date")) { tip.hidden = true; return; }
      var date = cell.getAttribute("data-date");
      var count = Number(cell.getAttribute("data-count"));
      tip.textContent = Core.formatDay(date) + ", 2026 · " + count + " contribution" + (count === 1 ? "" : "s");
      var cr = cell.getBoundingClientRect();
      var pr = panel.getBoundingClientRect();
      tip.style.left = (cr.left - pr.left + cr.width / 2) + "px";
      tip.style.top = (cr.top - pr.top) + "px";
      tip.hidden = false;
    }
    grid.addEventListener("mouseover", showTip);
    grid.addEventListener("mouseout", function () { tip.hidden = true; });
    grid.addEventListener("scroll", function () { tip.hidden = true; }, true);
    document.addEventListener("scroll", function () { tip.hidden = true; }, true);

    var first = DATA.contributions.first_active_day;
    var last = DATA.contributions.last_active_day;
    var cap = $("#heatmap-caption");
    cap.innerHTML = "";
    cap.appendChild(el("strong", { text: Core.fmtNumber(STATS.contributions) + " contributions" }));
    cap.appendChild(document.createTextNode(" on " + STATS.activeDays + " days — every one of them between " + Core.formatDay(first) + " and " + Core.formatDay(last) + ", 2026."));
  }

  // ------------------------------------------------------------- sprint

  function renderSprint() {
    var days = Core.sprintDays(DATA);
    var grid = $("#sprint-grid");
    var max = days.reduce(function (m, d) { return Math.max(m, d.contributions); }, 0);
    grid.innerHTML = "";

    days.forEach(function (d) {
      var btn = el("button", {
        type: "button",
        class: "sprint-day reveal",
        "data-date": d.date,
        "aria-pressed": "false",
        "aria-label": Core.formatDay(d.date) + ": " + d.contributions + " contributions, " + d.repos.length + " repositories created",
      });
      btn.appendChild(el("div", { class: "sd-top" }, [
        el("span", { class: "sd-weekday", text: d.weekday }),
        el("span", { class: "sd-daynum", text: "Dec " + d.dayNum }),
      ]));
      btn.appendChild(el("div", { class: "sd-contrib" }, [
        document.createTextNode("● "),
        el("b", { text: String(d.contributions) }),
        document.createTextNode(" contributions"),
      ]));
      var pct = max ? Math.round((d.contributions / max) * 100) : 0;
      btn.appendChild(el("div", { class: "sd-meter" }, el("i", { style: "width:" + pct + "%" })));

      var repos = el("div", { class: "sd-repos" });
      if (d.repos.length === 0) {
        repos.appendChild(el("span", { class: "sd-none", text: "no new repo" }));
      } else {
        d.repos.forEach(function (r) {
          repos.appendChild(el("span", { class: "sd-repo" + (r.is_fork ? " fork" : ""), text: r.name + (r.is_fork ? " (fork)" : ""), title: r.tagline }));
        });
      }
      btn.appendChild(repos);
      btn.addEventListener("click", function () {
        state.day = state.day === d.date ? null : d.date;
        syncSprintPressed();
        renderWork();
        if (state.day) {
          var target = $("#work");
          if (target && target.scrollIntoView) target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
        }
      });
      grid.appendChild(btn);
    });

    var peak = days.reduce(function (a, b) { return b.contributions > a.contributions ? b : a; }, days[0]);
    var quiet = days.filter(function (d) { return d.repos.length === 0; });
    var note = $("#sprint-note");
    var peakRepos = peak.repos.map(function (r) { return r.name; }).join(", ") || "no new repo";
    note.textContent = "Peak day: " + Core.formatDay(peak.date) + " — " + peak.contributions + " contributions and " +
      peak.repos.length + " new repo" + (peak.repos.length === 1 ? "" : "s") + " (" + peakRepos + "). " +
      (quiet.length ? Core.formatDay(quiet[0].date) + (quiet.length > 1 ? " and " + Core.formatDay(quiet[quiet.length - 1].date) : "") + " had commits but no new repository. " : "");
  }

  function syncSprintPressed() {
    $$(".sprint-day").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-date") === state.day ? "true" : "false");
    });
  }

  // ------------------------------------------------------------- work

  function primaryLanguages() {
    var counts = {};
    DATA.repos.forEach(function (r) {
      var k = r.language || "Other";
      counts[k] = (counts[k] || 0) + 1;
    });
    return Object.keys(counts).map(function (k) { return { lang: k, n: counts[k] }; })
      .sort(function (a, b) { return b.n - a.n || a.lang.localeCompare(b.lang); });
  }

  function renderFilters() {
    var wrap = $("#lang-filters");
    wrap.innerHTML = "";
    var chips = [{ lang: "ALL", n: DATA.repos.length, label: "All" }].concat(
      primaryLanguages().map(function (x) { return { lang: x.lang, n: x.n, label: x.lang === "Other" ? "Other" : x.lang }; })
    );
    chips.forEach(function (c) {
      var btn = el("button", {
        type: "button",
        class: "chip",
        "data-lang": c.lang,
        "aria-pressed": state.lang === c.lang ? "true" : "false",
      });
      if (c.lang !== "ALL" && Core.LANG_COLORS[c.lang]) btn.appendChild(el("i", { class: "chip-dot", style: "background:" + Core.LANG_COLORS[c.lang] }));
      btn.appendChild(document.createTextNode(c.label + " "));
      btn.appendChild(el("span", { class: "chip-n", text: String(c.n) }));
      btn.addEventListener("click", function () {
        state.lang = c.lang;
        $$(".chip", wrap).forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-lang") === state.lang ? "true" : "false"); });
        renderWork();
      });
      wrap.appendChild(btn);
    });
  }

  function repoCard(r) {
    var card = el("article", { class: "repo-card reveal" });
    var top = el("div", { class: "repo-top" }, [
      el("h3", { class: "repo-name" }, el("a", { href: r.url, target: "_blank", rel: "noopener noreferrer", text: r.name })),
      el("span", { class: "badge day", text: Core.formatDay(r.created_day) }),
      r.is_fork ? el("span", { class: "badge fork", text: "fork · not counted" }) : null,
    ]);
    card.appendChild(top);
    card.appendChild(el("p", { class: "repo-tagline", text: r.tagline }));

    var langs = Object.keys(r.languages || {}).map(function (k) { return { lang: k, bytes: r.languages[k] }; })
      .sort(function (a, b) { return b.bytes - a.bytes; });
    var total = langs.reduce(function (a, l) { return a + l.bytes; }, 0);
    if (total > 0) {
      var bar = el("div", { class: "repo-langs", "aria-hidden": "true" });
      langs.forEach(function (l) {
        bar.appendChild(el("i", {
          style: "width:" + ((l.bytes / total) * 100).toFixed(2) + "%;background:" + (Core.LANG_COLORS[l.lang] || "#94a3b8"),
          title: l.lang + " " + Math.round((l.bytes / total) * 100) + "%",
        }));
      });
      card.appendChild(bar);
    } else {
      card.appendChild(el("div", { class: "repo-langs nolang", "aria-hidden": "true" }));
    }

    var foot = el("div", { class: "repo-foot" });
    if (r.language) {
      foot.appendChild(el("span", null, [
        el("i", { class: "lang-dot", style: "background:" + (Core.LANG_COLORS[r.language] || "#94a3b8") }),
        document.createTextNode(r.language),
      ]));
    }
    foot.appendChild(el("span", { text: r.commits + (r.commits === 1 ? " commit" : " commits") }));
    if (r.license) foot.appendChild(el("span", { text: r.license }));
    if (r.topics && r.topics.length) foot.appendChild(el("span", { text: "#" + r.topics.slice(0, 2).join(" #") }));

    var links = el("div", { class: "repo-links" });
    if (r.demo_url) links.appendChild(el("a", { class: "repo-link live", href: r.demo_url, target: "_blank", rel: "noopener noreferrer", text: "Live ↗", "aria-label": "Live demo of " + r.name }));
    links.appendChild(el("a", { class: "repo-link", href: r.url, target: "_blank", rel: "noopener noreferrer", text: "Code ↗", "aria-label": "Source code of " + r.name + " on GitHub" }));
    foot.appendChild(links);
    card.appendChild(foot);
    return card;
  }

  function renderWork() {
    var list = DATA.repos.slice();
    if (state.lang !== "ALL") {
      list = list.filter(function (r) { return (r.language || "Other") === state.lang; });
    }
    if (state.day) {
      list = list.filter(function (r) { return r.created_day === state.day; });
    }
    if (state.sort === "newest") list.sort(function (a, b) { return b.created_at.localeCompare(a.created_at); });
    else if (state.sort === "oldest") list.sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
    else list.sort(function (a, b) { return a.name.localeCompare(b.name); });

    var grid = $("#repo-grid");
    grid.innerHTML = "";
    var frag = document.createDocumentFragment();
    list.forEach(function (r) { frag.appendChild(repoCard(r)); });
    grid.appendChild(frag);

    var count = $("#work-count");
    var bits = ["Showing " + list.length + " of " + DATA.repos.length + " repositories"];
    if (state.lang !== "ALL") bits.push("language: " + (state.lang === "Other" ? "Other" : state.lang));
    if (state.day) bits.push("created " + Core.formatDay(state.day));
    count.textContent = bits.join(" · ");

    var clear = $("#clear-day");
    if (state.day) {
      clear.hidden = false;
      clear.textContent = "✕ " + Core.formatDay(state.day) + " only";
    } else {
      clear.hidden = true;
    }
    $("#work-empty").hidden = list.length !== 0;
    observeReveals(grid);
  }

  // ------------------------------------------------------------- insights

  function renderInsights() {
    var grid = $("#insight-grid");
    grid.innerHTML = "";
    Core.insights(DATA, STATS).forEach(function (it) {
      grid.appendChild(el("div", { class: "insight reveal" }, [
        el("div", { class: "insight-value", text: it.value }),
        el("div", { class: "insight-label", text: it.label }),
        el("p", { class: "insight-note", text: it.note }),
      ]));
    });

    // Commit clock
    var clock = $("#commit-clock");
    clock.innerHTML = "";
    var hours = DATA.commit_hours_kst;
    var max = hours.reduce(function (a, b) { return Math.max(a, b); }, 0);
    var peak = Core.peakHour(hours);
    hours.forEach(function (c, h) {
      var hPct = max ? Math.max(3, Math.round((c / max) * 100)) : 0;
      var bar = el("i", {
        class: "clock-bar" + (h === peak.hour ? " peak" : "") + (c === 0 ? " zero" : ""),
        style: "height:" + (c === 0 ? 3 : hPct) + "%",
        title: pad2(h) + ":00 KST — " + c + " commit" + (c === 1 ? "" : "s"),
      });
      var tick = el("span", { class: "clock-tick", text: h % 3 === 0 ? String(h) : "" });
      clock.appendChild(el("div", { class: "clock-bar-wrap", title: pad2(h) + ":00 KST — " + c + " commit" + (c === 1 ? "" : "s") }, [bar, tick]));
    });
    var night = STATS.nightShare;
    $("#clock-note").innerHTML = "";
    $("#clock-note").appendChild(el("span", null, [
      el("strong", { text: pad2(peak.hour) + ":00 KST" }),
      document.createTextNode(" is the golden hour — " + peak.count + " of " + STATS.commitsAnalysed + " commits. " +
        night.night + " commits (" + Math.round(night.share * 100) + "%) landed between midnight and 06:00."),
    ]));

    // Language mix
    var bar = $("#lang-bar");
    bar.innerHTML = "";
    var legend = $("#lang-legend");
    legend.innerHTML = "";
    STATS.languages.forEach(function (l) {
      var pct = l.share * 100;
      bar.appendChild(el("i", { style: "width:" + pct.toFixed(2) + "%;background:" + l.color, title: l.lang + " — " + pct.toFixed(1) + "%" }));
      legend.appendChild(el("li", null, [
        el("i", { class: "sw", style: "background:" + l.color }),
        document.createTextNode(l.lang),
        el("span", { class: "val", text: pct.toFixed(1) + "%" }),
      ]));
    });
  }

  // ------------------------------------------------------------- writing

  function renderWriting() {
    var wrap = $("#writing-list");
    wrap.innerHTML = "";
    DATA.writing.forEach(function (w) {
      var d = new Date(w.published_kst);
      var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var nice = months[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
      var card = el("article", { class: "writing-card reveal" }, [
        el("p", { class: "writing-kicker", text: "First post on DEV · " + nice + " · " + w.reading_time_minutes + " min read" }),
        el("h3", { class: "writing-title" }, el("a", { href: w.url, target: "_blank", rel: "noopener noreferrer", text: w.title })),
        w.description ? el("p", { class: "writing-desc", text: w.description }) : null,
        el("div", { class: "writing-meta" }, w.tags.map(function (t) { return el("span", { class: "tag", text: "#" + t }); })),
      ]);
      wrap.appendChild(card);
    });
  }

  // ------------------------------------------------------------- Gemini panel

  var ai = { key: "", model: "", busy: false };

  function setStatus(msg, kind) {
    var s = $("#ai-status");
    s.textContent = msg;
    s.className = "ai-status" + (kind ? " " + kind : "");
  }

  function storageGet(k) { try { return window.localStorage.getItem(k) || ""; } catch (_) { return ""; } }
  function storageSet(k, v) { try { window.localStorage.setItem(k, v); } catch (_) { /* private mode */ } }
  function storageDel(k) { try { window.localStorage.removeItem(k); } catch (_) { /* ignore */ } }

  function refreshButtons() {
    var has = Boolean(ai.key);
    $("#reload-models").disabled = !has || ai.busy;
    $("#generate-story").disabled = !has || !ai.model || ai.busy;
    $("#gemini-model").disabled = !has || models.length === 0;
  }

  function renderPromptPreview() {
    var req = Gemini.buildStoryRequest(COMPACT);
    var preview =
      "POST " + Gemini.generateUrl("{model}") + "\n" +
      "x-goog-api-key: ●●●● (your key, kept in this browser)\n" +
      "Content-Type: application/json\n\n" +
      JSON.stringify(req, null, 2);
    $("#prompt-preview").textContent = preview;
  }

  function populateModels() {
    var sel = $("#gemini-model");
    sel.innerHTML = "";
    if (!models.length) {
      sel.appendChild(el("option", { value: "", text: "No text model found for this key" }));
      ai.model = "";
      refreshButtons();
      return;
    }
    models.forEach(function (m) {
      sel.appendChild(el("option", { value: m.name, text: m.displayName + "  (" + m.name + ")" }));
    });
    var saved = storageGet(CONFIG.modelStorage);
    var pick = models.some(function (m) { return m.name === saved; }) ? saved : Gemini.pickDefaultModel(models);
    sel.value = pick;
    ai.model = pick;
    refreshButtons();
  }

  function loadModels(key) {
    setStatus("Loading Gemini models…");
    refreshButtons();
    return Gemini.listModels(key).then(function (list) {
      models = list;
      populateModels();
      if (!list.length) {
        setStatus("The key works, but no text generation model is available on it.", "err");
        return;
      }
      setStatus(list.length + " Gemini models available. Pick one and generate — the call goes straight from this browser to Google.", "ok");
    }).catch(function (err) {
      models = [];
      populateModels();
      setStatus(err.message || String(err), "err");
    });
  }

  function applyKey(key, opts) {
    ai.key = key;
    if (opts && opts.save) storageSet(CONFIG.keyStorage, key);
    var input = $("#gemini-key");
    if (input.value !== key) input.value = key;
    if (!key) {
      models = [];
      ai.model = "";
      $("#gemini-model").innerHTML = "";
      $("#gemini-model").appendChild(el("option", { value: "", text: "Save a key to load models…" }));
      refreshButtons();
      return;
    }
    loadModels(key);
  }

  var story = null;
  var storyMeta = null;

  function renderStory(st) {
    var box = $("#story");
    box.innerHTML = "";
    box.hidden = false;
    $("#ai-empty").hidden = true;

    box.appendChild(el("h3", { class: "story-headline", text: st.headline || "My 2026" }));
    if (st.one_liner) box.appendChild(el("p", { class: "story-oneliner", text: "“" + st.one_liner + "”" }));

    if (Array.isArray(st.chapters) && st.chapters.length) {
      var ol = el("ol", { class: "story-chapters" });
      st.chapters.forEach(function (ch) {
        ol.appendChild(el("li", { class: "chapter" }, [
          el("span", { class: "chapter-day", text: ch.day || "" }),
          el("h4", { text: ch.title || "" }),
          el("p", { text: ch.body || "" }),
        ]));
      });
      box.appendChild(ol);
    }

    if (Array.isArray(st.numbers_that_matter) && st.numbers_that_matter.length) {
      var nums = el("div", { class: "story-numbers" });
      st.numbers_that_matter.forEach(function (n) {
        nums.appendChild(el("div", { class: "num" }, [el("strong", { text: String(n.value) }), el("span", { text: n.label })]));
      });
      box.appendChild(nums);
    }

    if (Array.isArray(st.looking_ahead) && st.looking_ahead.length) {
      var ul = el("ul");
      st.looking_ahead.forEach(function (x) { ul.appendChild(el("li", { text: x })); });
      box.appendChild(el("div", { class: "story-ahead" }, [el("h4", { text: "Looking ahead to 2027" }), ul]));
    }

    var tokens = storyMeta && storyMeta.usage ? storyMeta.usage.totalTokens : null;
    var when = new Date();
    var stamp = when.getFullYear() + "-" + pad2(when.getMonth() + 1) + "-" + pad2(when.getDate()) + " " + pad2(when.getHours()) + ":" + pad2(when.getMinutes());
    box.appendChild(el("p", {
      class: "story-meta",
      text: "Generated live by " + (storyMeta.model || ai.model) + " · Google Gemini API · " +
        (tokens ? tokens + " tokens · " : "") + "browser time " + stamp + " · your key never left this tab except to Google",
    }));
  }

  function generateStory() {
    if (ai.busy || !ai.key || !ai.model) return;
    ai.busy = true;
    var btn = $("#generate-story");
    btn.classList.add("busy");
    refreshButtons();
    setStatus("Gemini is reading your archive and writing the 2026 entry…");
    Gemini.generateStory(ai.key, ai.model, COMPACT).then(function (res) {
      story = res.story;
      storyMeta = res;
      renderStory(res.story);
      $("#ask-panel").hidden = false;
      var t = res.usage ? res.usage.totalTokens + " tokens" : "";
      setStatus("Done — " + (res.model || ai.model) + (t ? " · " + t : "") + ". Ask a follow-up below, or generate again.", "ok");
    }).catch(function (err) {
      setStatus(err.message || String(err), "err");
    }).then(function () {
      ai.busy = false;
      btn.classList.remove("busy");
      refreshButtons();
    });
  }

  var asking = false;
  function askArchive(question) {
    if (asking || !ai.key || !ai.model || !question) return;
    asking = true;
    var log = $("#ask-log");
    var qa = el("div", { class: "qa" });
    qa.appendChild(el("p", { class: "qa-q", text: question }));
    var a = el("p", { class: "qa-a pending", text: "" });
    qa.appendChild(a);
    log.appendChild(qa);
    qa.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "nearest" });
    $("#ask-btn").disabled = true;

    Gemini.askArchive(ai.key, ai.model, COMPACT, question, function (text) {
      a.textContent = text;
    }).then(function (full) {
      if (!full) a.textContent = "Gemini returned an empty answer.";
    }).catch(function (err) {
      a.classList.remove("pending");
      a.classList.add("qa-err");
      a.textContent = err.message || String(err);
    }).then(function () {
      a.classList.remove("pending");
      asking = false;
      $("#ask-btn").disabled = false;
    });
  }

  function bindAI() {
    renderPromptPreview();

    var saved = storageGet(CONFIG.keyStorage);
    if (saved) {
      ai.key = saved;
      $("#gemini-key").value = saved;
      loadModels(saved);
    }

    $("#key-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var key = $("#gemini-key").value.trim();
      if (!key) { setStatus("Paste a free Google AI Studio API key first (aistudio.google.com/apikey).", "err"); return; }
      if (!/^AIza[0-9A-Za-z_\-]{10,}$/.test(key) && key.length < 20) {
        setStatus("That does not look like a Gemini API key — AI Studio keys start with “AIza”.", "err");
        return;
      }
      applyKey(key, { save: true });
    });

    $("#forget-key").addEventListener("click", function () {
      storageDel(CONFIG.keyStorage);
      storageDel(CONFIG.modelStorage);
      ai.key = "";
      applyKey("", { save: false });
      setStatus("Key removed from this browser.");
    });

    $("#reload-models").addEventListener("click", function () {
      if (ai.key) loadModels(ai.key);
    });

    $("#gemini-model").addEventListener("change", function (e) {
      ai.model = e.target.value;
      storageSet(CONFIG.modelStorage, ai.model);
      refreshButtons();
    });

    $("#generate-story").addEventListener("click", generateStory);

    $("#ask-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = $("#ask-input").value.trim();
      if (!q) return;
      $("#ask-input").value = "";
      askArchive(q);
    });

    $("#copy-prompt").addEventListener("click", function () {
      var text = Gemini.buildStoryPrompt(COMPACT);
      var done = function () {
        $("#copy-state").textContent = "Copied — paste it into AI Studio.";
        setTimeout(function () { $("#copy-state").textContent = ""; }, 2600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
      } else {
        fallbackCopy(text);
        done();
      }
    });

    function fallbackCopy(text) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (_) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  // ------------------------------------------------------------- misc wiring

  function bindGeneral() {
    $("#clear-day").addEventListener("click", function () {
      state.day = null;
      syncSprintPressed();
      renderWork();
    });
    $("#sort-select").addEventListener("change", function (e) {
      state.sort = e.target.value;
      renderWork();
    });
    $("#reset-filters").addEventListener("click", function () {
      state.lang = "ALL";
      state.day = null;
      syncSprintPressed();
      $$("#lang-filters .chip").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-lang") === "ALL" ? "true" : "false"); });
      renderWork();
    });
    var repoLink = $("#repo-link");
    if (repoLink) repoLink.href = CONFIG.repoUrl;
  }

  // ------------------------------------------------------------- boot

  function renderAll() {
    STATS = Core.computeStats(DATA);
    COMPACT = Core.compactForPrompt(DATA);
    var gen = $("#generated-at");
    if (gen) gen.textContent = "Data file generated at " + DATA.meta.generated_at + " (" + DATA.meta.timezone + ").";
    renderHero();
    renderHeatmap();
    renderSprint();
    renderFilters();
    renderWork();
    renderInsights();
    renderWriting();
    bindAI();
    observeReveals(document);
  }

  function loadData() {
    if (window.__ARCHIVE_DATA__) return Promise.resolve(window.__ARCHIVE_DATA__);
    return fetch(CONFIG.dataUrl).then(function (r) {
      if (!r.ok) throw new Error("Could not load " + CONFIG.dataUrl + " (" + r.status + ")");
      return r.json();
    });
  }

  function boot() {
    bindGeneral();
    loadData().then(function (data) {
      DATA = data;
      renderAll();
    }).catch(function (err) {
      var main = $("#main");
      var box = el("p", { class: "empty-note", text: "The archive data could not be loaded: " + (err.message || err) });
      main.insertBefore(box, main.firstChild);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
