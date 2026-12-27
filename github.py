"""Read-only GitHub REST adapter. All paths originate locally."""

import time
from urllib.parse import parse_qs, urlsplit

import httpx

SECTIONS = (
    "meta",
    "pulls",
    "views",
    "clones",
    "referrers",
    "paths",
    "releases",
    "languages",
    "activity",
    "frequency",
)


class Unavailable(Exception):
    pass


class StopSync(Unavailable):
    pass


def client(token):
    return httpx.Client(
        base_url="https://api.github.com",
        timeout=20,
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2026-03-10",
            "User-Agent": "RepoLens-local",
        },
    )


def get(http, path, *, etag=None, **params):
    for delay in (0, 1, 3):
        if delay:
            time.sleep(delay)
        r = http.get(
            path, params=params, headers={"If-None-Match": etag} if etag else {}
        )
        if etag and r.status_code == 304:
            return r
        if r.status_code == 401:
            raise StopSync("GitHub odrzucił token (401).")
        if r.status_code == 429 or (
            r.status_code == 403
            and (
                r.headers.get("x-ratelimit-remaining") == "0"
                or "retry-after" in r.headers
                or "rate limit" in r.text.lower()
            )
        ):
            raise StopSync("Limit API GitHuba. Ponów synchronizację później.")
        if r.status_code == 202:
            continue
        if r.status_code in (403, 404):
            raise Unavailable(f"HTTP {r.status_code} · sprawdź nazwę i uprawnienia.")
        if r.status_code == 422 and path.endswith("/stats/code_frequency"):
            raise Unavailable(
                "GitHub nie zwraca zmian linii dla tego repozytorium (422)."
            )
        if r.status_code not in (200, 204):
            raise Unavailable(f"GitHub HTTP {r.status_code}")
        return r
    raise Unavailable("GitHub oblicza statystyki. Odśwież później (202).")


def pages(http, path):
    page = 1
    while True:
        r = get(http, path, per_page=100, page=page)
        if r.status_code == 204:
            return
        yield from r.json()
        if "next" not in r.links:
            return
        page += 1


def releases(http, root):
    result = []
    for rel in pages(http, root + "/releases"):
        if rel["draft"]:
            continue
        assets = rel["assets"]
        if len(assets) >= 30:
            assets = pages(http, f"{root}/releases/{int(rel['id'])}/assets")
        files = [
            {"id": a["id"], "name": a["name"], "count": a["download_count"]}
            for a in assets
        ]
        result.append(
            {
                "id": rel["id"],
                "tag": rel["tag_name"],
                "date": rel["published_at"],
                "pre": rel["prerelease"],
                "files": files,
                "count": sum(a["count"] for a in files),
            }
        )
    return result


def fetch(http, name, section, cached=None):
    """Return parsed data and an optional validator for a single response."""
    root = "/repos/" + name
    if section == "releases":
        return releases(http, root), None
    if section == "pulls":
        r = get(http, root + "/pulls", state="open", per_page=1)
        if "last" in r.links:
            return int(
                parse_qs(urlsplit(r.links["last"]["url"]).query)["page"][0]
            ), None
        if "next" in r.links:
            return sum(1 for _ in pages(http, root + "/pulls")), None
        return len(r.json()), None
    path = {
        "meta": "",
        "views": "/traffic/views",
        "clones": "/traffic/clones",
        "paths": "/traffic/popular/paths",
        "referrers": "/traffic/popular/referrers",
        "languages": "/languages",
        "activity": "/stats/commit_activity",
        "frequency": "/stats/code_frequency",
    }[section]
    r = get(http, root + path, etag=cached[0] if cached else None)
    if r.status_code == 304:
        return cached[1], cached[0]
    validator = (
        r.headers.get("etag")
        if section in ("meta", "languages", "activity", "frequency")
        else None
    )
    if r.status_code == 204:
        if section in ("activity", "frequency", "paths", "referrers"):
            return [], None
        raise Unavailable("Brak danych z GitHuba.")
    data = r.json()
    if section == "meta":
        return {
            key: data.get(key)
            for key in (
                "stargazers_count",
                "forks_count",
                "subscribers_count",
                "open_issues_count",
                "default_branch",
                "visibility",
                "archived",
                "pushed_at",
                "language",
                "size",
            )
        }, validator
    return data, validator
