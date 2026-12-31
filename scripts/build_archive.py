#!/usr/bin/env python3
"""Build data/archive-2026.json from the raw GitHub + DEV snapshots in scripts/raw/.

The raw snapshots were fetched on 2026-12-31 (KST) from public sources:
  - GitHub REST API (via the `gh` CLI): repos, languages, commits
  - GitHub GraphQL API: the 2026 contribution calendar of @projunyoung0-dev
  - dev.to public API: articles of @mujeoknotes

Run:  python3 scripts/build_archive.py
"""
import json
import pathlib
from datetime import datetime, timezone, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "scripts" / "raw"
OUT = ROOT / "data" / "archive-2026.json"
KST = timezone(timedelta(hours=9))

# Editorial one-liners written from each repository's README (fetched 2026-12-31).
# `demo` links were checked with an HTTP request on 2026-12-31 (all returned 200).
CURATION = {
    "jeopsupyo": {
        "tagline": "A weekly map of Korea's AI-recommended certificate rankings, so you can see how often the \"#1 pick\" actually holds.",
        "demo": "https://projunyoung0-dev.github.io/jeopsupyo/",
    },
    "gotgam-runway-2027": {
        "tagline": "GOTGAM!! — a one-button arcade retelling of the Korean folk tale \"The Tiger and the Dried Persimmon\", made for Runway AI Festival 2027 (Gaming prototype).",
        "demo": "https://projunyoung0-dev.github.io/gotgam-runway-2027/",
    },
    "flick-or-flop": {
        "tagline": "FLICK OR FLOP — a 60-second, one-mouse booth arcade game for the Cloud9 × JetBrains \"Sky's The Limit\" Hackathon (Category 3).",
        "demo": "https://projunyoung0-dev.github.io/flick-or-flop/",
    },
    "signback-iris5": {
        "tagline": "SignBack — free ASL practice that reads your signing, not your voice. Built for The IRIS 5 Hackathon (Sign-Speak).",
        "demo": "https://projunyoung0-dev.github.io/signback-iris5/",
    },
    "zombie-hide-seek": {
        "tagline": "밤의 복도: 좀비 숨바꼭질 — a browser hide-and-seek experience against an AI zombie (Korean).",
        "demo": "https://projunyoung0-dev.github.io/zombie-hide-seek/",
    },
    "neon-drop": {
        "tagline": "NEON DROP — a block puzzle web game.",
        "demo": "https://projunyoung0-dev.github.io/neon-drop/",
    },
    "hackmas-ugly-sweater-cardwall": {
        "tagline": "The Ugly Sweater Cardwall — every GitHub issue becomes one gloriously tacky sweater (Fly.io Hack-mas 2026).",
        "demo": "https://hackmas-notes-callv.sprites.app",
    },
    "hackmas-ugly-sweater-oracle": {
        "tagline": "The Ugly Sweater Oracle — a personal agent on a Fly.io Sprite that knits your message into a unique ugly Christmas sweater SVG and hangs it on GitHub.",
        "demo": "https://hackmas-notes-callv.sprites.app",
    },
    "sentry-agent-tracing": {
        "tagline": "Mujeok Outing Agent — a tiny tool-calling weather agent, traced with Sentry Agent Tracing (v1 vs v2 traces).",
        "demo": None,
    },
    "quickcalc-hub": {
        "tagline": "QuickCalc Hub — 12 free, fast everyday calculators for money, dates and quick math.",
        "demo": "https://projunyoung0-dev.github.io/quickcalc-hub/",
    },
    "localfilekit": {
        "tagline": "LocalFileKit — browser-only subtitle, CSV and JSON tools. No uploads, no accounts, no trackers.",
        "demo": "https://projunyoung0-dev.github.io/localfilekit/",
    },
    "pgvector-agent-memory": {
        "tagline": "PostgreSQL + pgvector reproduction scripts for giving a small Python AI agent persistent memory: remember, dedupe, recall, budget, forget.",
        "demo": None,
    },
    "bytex": {
        "tagline": "Bytex — a fork of an event-driven algorithmic trading engine for .NET (Apache-2.0). Not counted in this archive's totals.",
        "demo": None,
    },
    "anomapay-privacy-lens": {
        "tagline": "Privacy Lens — a single-file explorer that shows exactly what a payment reveals, for the BNB Privacy Hackathon (AnomaPay track).",
        "demo": "https://projunyoung0-dev.github.io/anomapay-privacy-lens/",
    },
    "stellar-orbit-pulse": {
        "tagline": "OrbitPulse — an instant Stellar Testnet payment-proof and receipt explorer.",
        "demo": "https://projunyoung0-dev.github.io/stellar-orbit-pulse/",
    },
    "swiftfox-armor-bot": {
        "tagline": "SwiftFox — a single-file ARMOR controller bot for battle.training (Season 3 rules), written for the battle.training Bot Bounty.",
        "demo": "https://battle.training/bots/swiftfox",
    },
}

WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def writing_blurb(a: dict) -> str:
    """dev.to's own excerpt is cut mid-sentence; use a clean, factual one-liner instead."""
    if a["title"].startswith("Sentry showed my weather agent"):
        return ("A submission for the Sentry Agent Tracing Challenge — how tracing showed a small weather agent "
                "wasting 57.7% of its input tokens, and crashing on a city that doesn't exist.")
    return (a.get("description") or "").strip().rstrip(".") + "."


def kst(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(KST)


def main() -> None:
    repos_raw = json.loads((RAW / "repos_raw.json").read_text())
    details = {d["name"]: d for d in json.loads((RAW / "repo_details.json").read_text())}
    contrib = json.loads((RAW / "contrib2026.json").read_text())["data"]["user"]["contributionsCollection"]
    articles = json.loads((RAW / "devto_articles.json").read_text())

    cal = contrib["contributionCalendar"]
    days = [
        {"date": d["date"], "count": d["contributionCount"]}
        for w in cal["weeks"]
        for d in w["contributionDays"]
        if d["date"].startswith("2026-")
    ]
    assert len(days) == 365, len(days)
    active = [d for d in days if d["count"] > 0]

    repos = []
    commit_times = []
    for r in sorted(repos_raw, key=lambda x: x["createdAt"]):
        name = r["name"]
        d = details[name]
        cur = CURATION.get(name, {})
        created = kst(r["createdAt"])
        pushed = kst(r["pushedAt"])
        desc = (r.get("description") or "").strip()
        # GitHub fills the description with "Public" on some repos created without one.
        if desc.lower() == "public":
            desc = ""
        repo = {
            "name": name,
            "url": r["url"],
            "description": desc,
            "tagline": cur.get("tagline", desc),
            "created_at": r["createdAt"],
            "created_kst": created.isoformat(),
            "created_day": created.strftime("%Y-%m-%d"),
            "created_weekday": WEEKDAYS[created.weekday()],
            "pushed_kst": pushed.isoformat(),
            "language": (r.get("primaryLanguage") or {}).get("name"),
            "languages": d["languages"],
            "is_fork": r["isFork"],
            "license": d.get("license"),
            "topics": d.get("topics", []),
            "stars": r.get("stargazerCount", 0),
            "size_kb": d.get("size_kb"),
            "commits": d["all_commits"] if isinstance(d["all_commits"], int) else 0,
            "homepage": r.get("homepageUrl") or None,
            "demo_url": cur.get("demo"),
        }
        repos.append(repo)
        if not r["isFork"]:
            commit_times.extend(d["all_commit_dates"])
    commit_times.sort()

    # Commit hour (KST) histogram — computed here so the app and tests share one answer.
    hours = [0] * 24
    for t in commit_times:
        hours[kst(t).hour] += 1

    devto = []
    for a in articles:
        devto.append({
            "title": a["title"],
            "url": a["url"],
            "published_at": a["published_at"],
            "published_kst": kst(a["published_at"]).isoformat(),
            "reading_time_minutes": a["reading_time_minutes"],
            "tags": a["tag_list"],
            "description": writing_blurb(a),
            "reactions": a["public_reactions_count"],
            "comments": a["comments_count"],
        })

    out = {
        "meta": {
            "title": "Mujeok Notes — 2026 Archive",
            "generated_at": datetime(2026, 12, 31, 19, 55, tzinfo=KST).isoformat(),
            "timezone": "Asia/Seoul",
            "sources": [
                "GitHub REST API — public repositories, languages, commits (2026-12-31, via gh CLI)",
                "GitHub GraphQL API — contribution calendar 2026-01-01..2026-12-31 (2026-12-31)",
                "dev.to public API — articles of @mujeoknotes (2026-12-31)",
            ],
        },
        "profile": {
            "display_name": "Mujeok Notes",
            "pen_name_note": "Solo builder from South Korea — small AI agents, games and web tools.",
            "github_login": "projunyoung0-dev",
            "github_created_at": "2026-12-22T12:42:02Z",
            "devto_username": "mujeoknotes",
            "devto_joined": "2026-12-26",
            "github_url": "https://github.com/projunyoung0-dev",
            "devto_url": "https://dev.to/mujeoknotes",
        },
        "contributions": {
            "total": cal["totalContributions"],
            "commits": contrib["totalCommitContributions"],
            "issues": contrib["totalIssueContributions"],
            "pull_requests": contrib["totalPullRequestContributions"],
            "reviews": contrib["totalPullRequestReviewContributions"],
            "repos_with_commits": contrib["totalRepositoriesWithContributedCommits"],
            "active_days": len(active),
            "first_active_day": active[0]["date"] if active else None,
            "last_active_day": active[-1]["date"] if active else None,
            "days": days,
        },
        "repos": repos,
        "commit_times_kst": commit_times,
        "commit_hours_kst": hours,
        "writing": devto,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    # Same data as a script, so index.html also works when opened straight from disk (file://).
    js_out = OUT.with_suffix(".js")
    js_out.write_text(
        "/* Generated by scripts/build_archive.py — same content as archive-2026.json */\n"
        "window.__ARCHIVE_DATA__ = "
        + json.dumps(out, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    print("wrote", OUT, "and", js_out, "—", len(out["repos"]), "repos;", len(commit_times), "commit times;", sum(hours), "commits by hour")


if __name__ == "__main__":
    main()
