#!/usr/bin/env bash
# Refresh the raw public snapshots in scripts/raw/, then rebuild data/archive-2026.json.
# Needs: `gh` logged in (read-only public data) + curl + python3. No API keys are stored here.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p scripts/raw

echo "1/4 repositories …"
gh repo list projunyoung0-dev --limit 100 \
  --json name,description,createdAt,pushedAt,primaryLanguage,stargazerCount,isFork,url,homepageUrl,isArchived,forkCount \
  > scripts/raw/repos_raw.json

echo "2/4 2026 contribution calendar …"
gh api graphql -f query='query {
  user(login: "projunyoung0-dev") {
    contributionsCollection(from: "2026-01-01T00:00:00+09:00", to: "2026-12-31T23:59:59+09:00") {
      totalCommitContributions totalIssueContributions totalPullRequestContributions
      totalPullRequestReviewContributions totalRepositoriesWithContributedCommits
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
  }
}' > scripts/raw/contrib2026.json

echo "3/4 dev.to articles …"
curl -s "https://dev.to/api/articles?username=mujeoknotes&per_page=30" > scripts/raw/devto_articles.json

echo "4/4 languages, commits, topics, license per repo …"
python3 - <<'PY'
import json, subprocess
repos = json.load(open("scripts/raw/repos_raw.json"))
out = []
for r in repos:
    n = r["name"]
    def gh(path):
        p = subprocess.run(["gh", "api", path], capture_output=True, text=True)
        try:
            return json.loads(p.stdout)
        except Exception:
            return []
    langs = gh(f"repos/projunyoung0-dev/{n}/languages")
    commits = gh(f"repos/projunyoung0-dev/{n}/commits?per_page=100")
    detail = gh(f"repos/projunyoung0-dev/{n}")
    out.append({
        "name": n,
        "languages": langs if isinstance(langs, dict) else {},
        "all_commits": len(commits) if isinstance(commits, list) else 0,
        "all_commit_dates": [c["commit"]["author"]["date"] for c in commits] if isinstance(commits, list) else [],
        "topics": detail.get("topics", []) if isinstance(detail, dict) else [],
        "license": (detail.get("license") or {}).get("spdx_id") if isinstance(detail, dict) else None,
        "size_kb": detail.get("size") if isinstance(detail, dict) else None,
        "default_branch": detail.get("default_branch") if isinstance(detail, dict) else None,
        "has_pages": detail.get("has_pages") if isinstance(detail, dict) else None,
        "stargazers": detail.get("stargazers_count") if isinstance(detail, dict) else None,
    })
json.dump(out, open("scripts/raw/repo_details.json", "w"), ensure_ascii=False, indent=1)
print("   wrote scripts/raw/repo_details.json —", len(out), "repos")
PY

python3 scripts/build_archive.py
