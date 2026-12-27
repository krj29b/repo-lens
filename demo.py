"""Deterministic local fixtures, never mixed with real GitHub data."""

from datetime import timedelta
from random import Random

from storage import save

REPOS = {
    "studio/atlas-api": ("Python", 49, 824, 4820),
    "studio/orbit-ui": ("TypeScript", 36, 556, 3240),
    "studio/flux-cli": ("Rust", 24, 317, 2413),
    "studio/nova-docs": ("JavaScript", 13, 135, 0),
    "studio/pixel-kit": ("Go", 8, 92, 750),
}


def seed(db, now):
    for idx, (name, (lang, scale, stars, downloads)) in enumerate(REPOS.items()):
        rng = Random(idx)
        for key in ("views", "clones"):
            profile = (
                [5, 6, 5, 8, 7, 10, 7, 6, 9, 8, 12, 10, 11, 14]
                if key == "views"
                else [1, 2, 1, 3, 2, 4, 3, 2, 3, 2, 5, 3, 4, 6]
            )
            series = []
            for n in range(89, -1, -1):
                day = now.date() - timedelta(days=n)
                hits = int(scale * profile[13 - n % 14] * rng.uniform(0.8, 1.15))
                series.append(
                    {
                        "timestamp": str(day) + "T00:00:00Z",
                        "count": hits,
                        "uniques": int(hits * rng.uniform(0.36, 0.51)),
                    }
                )
                if n % 14 == 0:
                    window = series[-14:]
                    save(
                        db,
                        name,
                        key,
                        {
                            key: window,
                            "count": sum(x["count"] for x in window),
                            "uniques": int(0.69 * sum(x["uniques"] for x in window)),
                        },
                        (now - timedelta(days=n)).isoformat(),
                    )
        for n in range(13, -1, -1):
            stamp = (now - timedelta(days=n)).isoformat()
            meta = {
                "language": lang,
                "stargazers_count": stars,
                "forks_count": stars // 7,
                "subscribers_count": stars // 15,
                "open_issues_count": scale // 2,
                "default_branch": "main",
                "visibility": "private" if idx == 4 else "public",
                "archived": False,
                "pushed_at": (now - timedelta(hours=idx * 23 + 1)).isoformat(),
                "size": scale * 813,
            }
            save(db, name, "meta", meta, stamp)
            releases = []
            for j, weight in enumerate((0.58, 0.26, 0.16) if downloads else ()):
                files = [
                    {
                        "id": 100 * j + i,
                        "name": f"{name.split('/')[1]}-{platform}.zip",
                        "count": int(downloads * weight * fraction),
                    }
                    for i, (platform, fraction) in enumerate(
                        [("linux", 0.6), ("macos", 0.4)]
                    )
                ]
                releases.append(
                    {
                        "id": j,
                        "tag": f"v{idx + 1}.{5 - j}.0",
                        "date": (now - timedelta(days=15 + idx + j * 33)).isoformat(),
                        "pre": False,
                        "files": files,
                        "count": sum(a["count"] for a in files),
                    }
                )
            save(db, name, "releases", releases, stamp)
            stars += rng.randint(1, 7)
            if downloads:
                downloads += rng.randint(12, 79)
        weeks = [
            int(
                (
                    now.replace(hour=0, minute=0, second=0, microsecond=0)
                    - timedelta(days=(now.weekday() + 1) % 7, weeks=n)
                ).timestamp()
            )
            for n in range(51, -1, -1)
        ]
        samples = {
            "pulls": scale // 7,
            "languages": {
                lang: scale * 19033,
                "HTML": 19025,
                "CSS": 8690,
                "Shell": 3460,
            },
            "activity": [{"week": w, "total": rng.randint(1, scale)} for w in weeks],
            "frequency": [
                [w, rng.randint(100, 800), -rng.randint(10, 300)] for w in weeks
            ],
            "referrers": [
                {"referrer": k, "count": scale * v, "uniques": scale * v // 3}
                for k, v in zip(
                    ("Google", "github.com", "reddit.com", "Bing"), (14, 11, 7, 4)
                )
            ],
            "paths": [
                {
                    "path": f"/{name}" + k,
                    "title": name + k,
                    "count": scale * v,
                    "uniques": scale * v // 4,
                }
                for k, v in zip(("", "/releases", "/issues", "/wiki"), (50, 25, 16, 9))
            ],
        }
        for key, data in samples.items():
            save(db, name, key, data, now.isoformat())
