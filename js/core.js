/*!
 * 2026 Archive — core.js
 * Pure functions that turn data/archive-2026.json into the numbers the UI shows.
 * No DOM, no network: runs in the browser (window.ArchiveCore) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ArchiveCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LANG_COLORS = {
    HTML: "#fb923c",
    Python: "#60a5fa",
    JavaScript: "#facc15",
    CSS: "#a78bfa",
    "C#": "#34d399",
    TypeScript: "#38bdf8",
    Shell: "#94a3b8",
    Dockerfile: "#64748b",
  };
  const OTHER_COLOR = "#94a3b8";

  /** Parse YYYY-MM-DD as a UTC calendar date (no timezone surprises). */
  function parseDay(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }

  function dayOfWeek(dateStr) {
    return parseDay(dateStr).getUTCDay(); // 0 = Sunday
  }

  function monthOf(dateStr) {
    return Number(dateStr.slice(5, 7)); // 1..12
  }

  function weekdayName(dateStr) {
    return WEEKDAYS[dayOfWeek(dateStr)];
  }

  function formatDay(dateStr) {
    const [, m, d] = dateStr.split("-").map(Number);
    const wd = weekdayName(dateStr);
    return `${wd}, ${MONTHS[m - 1]} ${d}`;
  }

  function fmtNumber(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  /** Repos built during the year (forks are listed but never counted). */
  function originalRepos(data) {
    return data.repos.filter((r) => !r.is_fork);
  }

  function languageBytes(repos) {
    const out = {};
    for (const r of repos) {
      for (const [lang, bytes] of Object.entries(r.languages || {})) {
        out[lang] = (out[lang] || 0) + bytes;
      }
    }
    return out;
  }

  function languageShares(bytesByLang) {
    const total = Object.values(bytesByLang).reduce((a, b) => a + b, 0);
    return Object.entries(bytesByLang)
      .map(([lang, bytes]) => ({
        lang,
        bytes,
        share: total ? bytes / total : 0,
        color: LANG_COLORS[lang] || OTHER_COLOR,
      }))
      .sort((a, b) => b.bytes - a.bytes);
  }

  function busiestDay(days) {
    return days.reduce((best, d) => (d.count > (best ? best.count : -1) ? d : best), null);
  }

  function longestStreak(days) {
    let best = { start: null, end: null, length: 0 };
    let run = { start: null, end: null, length: 0 };
    for (const d of days) {
      if (d.count > 0) {
        if (!run.start) run = { start: d.date, end: d.date, length: 1 };
        else {
          run.end = d.date;
          run.length += 1;
        }
        if (run.length > best.length) best = { ...run };
      } else {
        run = { start: null, end: null, length: 0 };
      }
    }
    return best;
  }

  /**
   * Lay the 365 days out the way GitHub does: columns of weeks that start on Sunday.
   * Returns { weeks: [[day|null x7]], monthLabels: [{label, col}] }.
   */
  function buildHeatmap(days) {
    if (!days.length) return { weeks: [], monthLabels: [] };
    const weeks = [];
    let col = [];
    let cur = null;
    // Pad the first week so that days land on their real weekday row (0 = Sun).
    const firstDow = dayOfWeek(days[0].date);
    for (let i = 0; i < firstDow; i += 1) col.push(null);
    const monthLabels = [{ label: MONTHS[monthOf(days[0].date) - 1], col: 0 }];
    let lastMonth = monthOf(days[0].date);
    for (const d of days) {
      if (col.length === 0) {
        // A new column starts here; label it if this is the first day of a month
        // (or the very first day of the grid).
        const m = monthOf(d.date);
        const isMonthStart = Number(d.date.slice(8, 10)) <= 7;
        if (isMonthStart && m !== lastMonth) {
          monthLabels.push({ label: MONTHS[m - 1], col: weeks.length });
          lastMonth = m;
        }
      }
      col.push(d);
      if (col.length === 7) {
        weeks.push(col);
        col = [];
      }
    }
    if (col.length) {
      while (col.length < 7) col.push(null);
      weeks.push(col);
    }
    // The first column may be a partial week; move its label if the loop put one at col 0.
    return { weeks, monthLabels };
  }

  function heatLevel(count, max) {
    if (!count) return 0;
    if (max <= 1) return 4;
    const ratio = count / max;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }

  /** Commits per KST day, from commit_times_kst (ISO strings already in +09:00). */
  function commitsByDay(times) {
    const out = {};
    for (const t of times) {
      const day = t.slice(0, 10);
      out[day] = (out[day] || 0) + 1;
    }
    return out;
  }

  /**
   * The ten days of the December sprint: Dec 22 – Dec 31, 2026.
   * Each day: contributions, repo commits, and the repos created that day.
   */
  function sprintDays(data) {
    const byDay = new Map(data.contributions.days.map((d) => [d.date, d.count]));
    const commits = commitsByDay(data.commit_times_kst || []);
    const reposByDay = new Map();
    for (const r of data.repos) {
      if (!reposByDay.has(r.created_day)) reposByDay.set(r.created_day, []);
      reposByDay.get(r.created_day).push(r);
    }
    const out = [];
    for (let d = 22; d <= 31; d += 1) {
      const date = `2026-12-${String(d).padStart(2, "0")}`;
      out.push({
        date,
        weekday: weekdayName(date),
        dayNum: d,
        contributions: byDay.get(date) || 0,
        repoCommits: commits[date] || 0,
        repos: reposByDay.get(date) || [],
      });
    }
    return out;
  }

  function nightShare(hours) {
    const total = hours.reduce((a, b) => a + b, 0);
    const night = hours.slice(0, 6).reduce((a, b) => a + b, 0); // 00:00–05:59 KST
    return { night, total, share: total ? night / total : 0 };
  }

  function peakHour(hours) {
    let idx = 0;
    for (let i = 0; i < hours.length; i += 1) if (hours[i] > hours[idx]) idx = i;
    return { hour: idx, count: hours[idx] };
  }

  function weekendShare(times) {
    const total = times.length;
    const weekend = times.filter((t) => {
      const dow = dayOfWeek(t.slice(0, 10));
      return dow === 0 || dow === 6;
    }).length;
    return { weekend, total, share: total ? weekend / total : 0 };
  }

  /** One object with every headline number. */
  function computeStats(data) {
    const repos = originalRepos(data);
    const forks = data.repos.filter((r) => r.is_fork);
    const langs = languageShares(languageBytes(repos)); // the fork is excluded, as everywhere else in the totals
    const hours = data.commit_hours_kst;
    const streaks = longestStreak(data.contributions.days);
    const busiest = busiestDay(data.contributions.days);
    const peak = peakHour(hours);
    const night = nightShare(hours);
    const weekend = weekendShare(data.commit_times_kst || []);
    const withDemo = repos.filter((r) => r.demo_url).length;
    const testOrLicense = repos.filter((r) => r.license).length;
    return {
      projects: repos.length,
      forks: forks.length,
      contributions: data.contributions.total,
      commits: data.contributions.commits,
      issues: data.contributions.issues,
      pullRequests: data.contributions.pull_requests,
      activeDays: data.contributions.active_days,
      reposWithCommits: data.contributions.repos_with_commits,
      firstActiveDay: data.contributions.first_active_day,
      lastActiveDay: data.contributions.last_active_day,
      languages: langs,
      primaryLanguage: langs[0] ? langs[0].lang : null,
      totalBytes: langs.reduce((a, l) => a + l.bytes, 0),
      busiestDay: busiest,
      longestStreak: streaks,
      peakHour: peak,
      nightShare: night,
      weekendShare: weekend,
      commitsAnalysed: (data.commit_times_kst || []).length,
      withDemo,
      licensed: testOrLicense,
      posts: (data.writing || []).length,
    };
  }

  /** The insight cards under "What the numbers say". */
  function insights(data, stats) {
    const s = stats || computeStats(data);
    const out = [];
    if (s.busiestDay) {
      out.push({
        value: String(s.busiestDay.count),
        label: "busiest day",
        note: `${formatDay(s.busiestDay.date)}, 2026 — contributions on GitHub's graph.`,
      });
    }
    if (s.longestStreak.length) {
      out.push({
        value: `${s.longestStreak.length} days`,
        label: "longest streak",
        note: `${formatDay(s.longestStreak.start)} → ${formatDay(s.longestStreak.end)} without a zero.`,
      });
    }
    out.push({
      value: `${String(s.peakHour.hour).padStart(2, "0")}:00`,
      label: "golden hour (KST)",
      note: `${s.peakHour.count} of ${s.commitsAnalysed} commits were authored in this hour.`,
    });
    out.push({
      value: `${Math.round(s.nightShare.share * 100)}%`,
      label: "after midnight",
      note: `${s.nightShare.night} of ${s.nightShare.total} commits landed between 00:00 and 05:59 KST.`,
    });
    out.push({
      value: `${Math.round(s.weekendShare.share * 100)}%`,
      label: "on weekends",
      note: `${s.weekendShare.weekend} of ${s.weekendShare.total} commits were made on a Saturday or Sunday.`,
    });
    out.push({
      value: `${s.projects} + ${s.forks}`,
      label: "projects + fork",
      note: `${s.projects} original repositories and ${s.forks} fork created in 10 days.`,
    });
    return out;
  }

  /** Small, prompt-sized summary of the archive for Gemini. */
  function compactForPrompt(data) {
    const s = computeStats(data);
    return {
      person: {
        pen_name: data.profile.display_name,
        github: data.profile.github_login,
        devto: data.profile.devto_username,
        github_account_created: data.profile.github_created_at.slice(0, 10),
        devto_joined: data.profile.devto_joined,
        bio: data.profile.pen_name_note,
      },
      year: 2026,
      timezone: "Asia/Seoul",
      github_contributions_2026: {
        total: s.contributions,
        commits: s.commits,
        issues: s.issues,
        pull_requests: s.pullRequests,
        active_days: s.activeDays,
        first_day: s.firstActiveDay,
        last_day: s.lastActiveDay,
        by_active_day: data.contributions.days.filter((d) => d.count > 0).map((d) => ({ date: d.date, count: d.count })),
      },
      projects: originalRepos(data).map((r) => ({
        name: r.name,
        tagline: r.tagline,
        created: r.created_day,
        language: r.language,
        commits: r.commits,
        license: r.license || null,
        has_live_demo: Boolean(r.demo_url),
      })),
      fork: data.repos.filter((r) => r.is_fork).map((r) => ({ name: r.name, tagline: r.tagline, created: r.created_day })),
      writing: (data.writing || []).map((w) => ({
        title: w.title,
        published: w.published_kst.slice(0, 10),
        tags: w.tags,
        reading_minutes: w.reading_time_minutes,
      })),
      derived_facts: {
        busiest_day: s.busiestDay ? { date: s.busiestDay.date, contributions: s.busiestDay.count } : null,
        longest_streak: s.longestStreak,
        commits_by_hour_kst: data.commit_hours_kst,
        peak_hour_kst: s.peakHour.hour,
        night_commit_share: Math.round(s.nightShare.share * 100) + "%",
        weekend_commit_share: Math.round(s.weekendShare.share * 100) + "%",
        language_bytes: Object.fromEntries(s.languages.map((l) => [l.lang, l.bytes])),
        live_demos: s.withDemo,
      },
    };
  }

  return {
    WEEKDAYS,
    MONTHS,
    LANG_COLORS,
    parseDay,
    dayOfWeek,
    weekdayName,
    formatDay,
    fmtNumber,
    originalRepos,
    languageBytes,
    languageShares,
    busiestDay,
    longestStreak,
    buildHeatmap,
    heatLevel,
    commitsByDay,
    sprintDays,
    nightShare,
    peakHour,
    weekendShare,
    computeStats,
    insights,
    compactForPrompt,
  };
});
