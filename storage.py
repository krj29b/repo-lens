import json
import sqlite3
from contextlib import contextmanager
from datetime import date, timedelta


@contextmanager
def connect(path):
    connection = sqlite3.connect(path, timeout=10)
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def setup(db):
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS samples (
      repo TEXT, section TEXT, day TEXT, stamp TEXT, payload TEXT,
      PRIMARY KEY (repo,section,day));
    CREATE TABLE IF NOT EXISTS traffic (
      repo TEXT, section TEXT, day TEXT, hits INTEGER, uniques INTEGER,
      PRIMARY KEY (repo,section,day));
    CREATE TABLE IF NOT EXISTS validators (
      repo TEXT, section TEXT, etag TEXT, PRIMARY KEY (repo,section));
    CREATE TABLE IF NOT EXISTS errors (
      repo TEXT, section TEXT, detail TEXT, PRIMARY KEY (repo,section));
    """)


def cached(db, repo, section):
    row = db.execute(
        "SELECT etag FROM validators WHERE repo=? AND section=?", (repo, section)
    ).fetchone()
    if row and (sample := latest(db, repo, section)):
        return row[0], sample[1]


def save(db, repo, section, data, stamp, validator=None):
    if validator:
        db.execute(
            "INSERT OR REPLACE INTO validators VALUES (?,?,?)",
            (repo, section, validator),
        )
    else:
        db.execute("DELETE FROM validators WHERE repo=? AND section=?", (repo, section))
    day = stamp[:10]
    if section in ("views", "clones"):
        series = {
            row["timestamp"][:10]: (row["count"], row["uniques"])
            for row in data[section]
        }
        # A successful response may omit days with zero traffic.
        for offset in range(14):
            series.setdefault(
                str(date.fromisoformat(day) - timedelta(days=offset)), (0, 0)
            )
        for d, (hits, uniques) in series.items():
            # The oldest bucket can represent a partial day at the window boundary.
            if d < str(date.fromisoformat(day) - timedelta(days=13)):
                db.execute(
                    "INSERT OR IGNORE INTO traffic VALUES (?,?,?,?,?)",
                    (repo, section, d, hits, uniques),
                )
            else:
                db.execute(
                    "INSERT OR REPLACE INTO traffic VALUES (?,?,?,?,?)",
                    (repo, section, d, hits, uniques),
                )
    if section == "releases":
        old = latest(db, repo, section)
        previous = {r["id"]: r for r in old[1]} if old else {}
        for rel in data:
            prev = previous.get(rel["id"])
            rel["delta"] = rel["count"] - prev["count"] if prev else None
            rel["since"] = old[0] if prev else None
    db.execute(
        "INSERT OR REPLACE INTO samples VALUES (?,?,?,?,?)",
        (repo, section, day, stamp, json.dumps(data, ensure_ascii=False)),
    )
    db.execute("DELETE FROM errors WHERE repo=? AND section=?", (repo, section))


def latest(db, repo, section):
    row = db.execute(
        """SELECT stamp,payload FROM samples WHERE repo=? AND section=?
                        ORDER BY day DESC LIMIT 1""",
        (repo, section),
    ).fetchone()
    if row:
        return row[0], json.loads(row[1])


def read(db, repo, sections, today):
    result = {
        "name": repo,
        "stamps": {},
        "history": {},
        "errors": dict(
            db.execute("SELECT section,detail FROM errors WHERE repo=?", (repo,))
        ),
    }
    since = str(today - timedelta(days=89))
    for section in sections:
        row = latest(db, repo, section)
        if row:
            result["stamps"][section], result[section] = row
    for section in ("views", "clones"):
        rows = db.execute(
            """SELECT day,hits,uniques FROM traffic
                             WHERE repo=? AND section=? AND day>=? ORDER BY day""",
            (repo, section, since),
        )
        result["history"][section] = {d: [hits, uniques] for d, hits, uniques in rows}
    for section in ("meta", "releases"):
        rows = db.execute(
            """SELECT day,payload FROM samples
                             WHERE repo=? AND section=? AND day>=? ORDER BY day""",
            (repo, section, since),
        )
        result["history"][section] = {
            d: (
                json.loads(value)["stargazers_count"]
                if section == "meta"
                else sum(r["count"] for r in json.loads(value))
            )
            for d, value in rows
        }
    return result
