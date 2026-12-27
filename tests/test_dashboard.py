import os
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

import github
import main
import storage


class DashboardTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.yml = self.root / "repos.yml"
        self.yml.write_text("demo: false\nrepositories: [A/B, a/b]")
        self.board = main.Dashboard(self.root)

    def test_validate_and_deduplicate(self):
        self.assertEqual(self.board.names, ["a/b"])
        for bad in ["a/..", "a/b/c", "bad", "https://github.com/x/y"]:
            self.yml.write_text(f"repositories: [{bad}]")
            with self.assertRaises(ValueError):
                main.config(self.yml)

    def test_incremental_traffic_and_downloads(self):
        with storage.connect(self.board.path) as db:
            for hour, hits in ((1, 10), (2, 12)):
                stamp = f"2026-05-01T0{hour}:00:00Z"
                storage.save(
                    db,
                    "a/b",
                    "views",
                    {
                        "count": hits,
                        "uniques": 4,
                        "views": [{"timestamp": stamp, "count": hits, "uniques": 4}],
                    },
                    stamp,
                )
                storage.save(db, "a/b", "releases", [{"id": 4, "count": hits}], stamp)
            r = storage.read(db, "a/b", github.SECTIONS, date(2026, 5, 1))
            self.assertEqual(r["history"]["views"]["2026-05-01"], [12, 4])
            self.assertEqual(r["releases"][0]["delta"], 2)
            self.assertEqual(len(r["history"]["releases"]), 1)
            storage.save(
                db,
                "a/b",
                "views",
                {"count": 0, "uniques": 0, "views": []},
                "2026-05-23T12:00:00Z",
            )
            r = storage.read(db, "a/b", github.SECTIONS, date(2026, 5, 23))
            self.assertNotIn("2026-05-04", r["history"]["views"])
            self.assertEqual(r["history"]["views"]["2026-05-01"], [12, 4])

    def test_sync_and_partial_failure(self):
        run = 0
        today = main.now().date().isoformat()

        def handler(req):
            self.assertEqual(req.method, "GET")
            key = req.url.path.split("/")[-1]
            if key == "b":
                if run:
                    self.assertEqual(req.headers.get("if-none-match"), '"demo"')
                    return httpx.Response(304)
                return httpx.Response(
                    200, json={"stargazers_count": 7}, headers={"ETag": '"demo"'}
                )
            if key in ("views", "clones"):
                if run == 1 and key == "views":
                    return httpx.Response(403, json={})
                data = {"count": 10, "uniques": 3}
                data[key] = [{"timestamp": today, "count": 10, "uniques": 3}]
                return httpx.Response(200, json=data)
            if key == "languages":
                return httpx.Response(200, json={"ABC": 1})
            if key == "pulls":
                return httpx.Response(
                    200,
                    json=[{}],
                    headers={"Link": '<https://api.github.com/x?page=5>; rel="last"'},
                )
            return httpx.Response(200, json=[])

        def mock(token):
            return httpx.Client(
                base_url="https://api.github.com",
                transport=httpx.MockTransport(handler),
            )

        with (
            patch.dict(os.environ, GITHUB_TOKEN="dummy"),
            patch.object(github, "client", mock),
        ):
            for run in range(3):
                self.board.start()
                self.board.worker.join()
                r = self.board.snapshot()["repos"][0]
                self.assertEqual(self.board.message, "")
                self.assertEqual(set(r["errors"]), {"views"} if run == 1 else set())
                self.assertEqual(r["views"]["count"], 10)
                self.assertEqual(r["meta"]["stargazers_count"], 7)
                self.assertEqual(r["pulls"], 5)
                self.assertEqual(set(r["stamps"]), set(github.SECTIONS))

    def test_release_pages_and_files(self):
        def handler(req):
            page = int(req.url.params["page"])
            asset = {"id": 4, "name": "linux", "download_count": 2}
            rel = {
                "id": page,
                "tag_name": "v1",
                "published_at": "2026-01-03",
                "assets": [asset] * 30,
                "draft": False,
                "prerelease": False,
            }
            if req.url.path.endswith("/assets"):
                return httpx.Response(
                    200, json=[asset, dict(asset, id=5, download_count=4)]
                )
            if page == 1:
                return httpx.Response(
                    200,
                    json=[rel],
                    headers={"Link": '<https://api.github.com/x?page=2>; rel="next"'},
                )
            return httpx.Response(
                200, json=[dict(rel, assets=[]), dict(rel, draft=True)]
            )

        with httpx.Client(
            base_url="https://api.github.com", transport=httpx.MockTransport(handler)
        ) as http:
            data, _ = github.fetch(http, "a/b", "releases")
            self.assertEqual([x["count"] for x in data], [6, 0])

    @patch("github.time.sleep")
    def test_retry_and_stop(self, sleep):
        for status, exc in [
            (401, github.StopSync),
            (429, github.StopSync),
            (202, github.Unavailable),
        ]:
            with (
                httpx.Client(
                    base_url="https://api.github.com",
                    transport=httpx.MockTransport(
                        lambda req, code=status: httpx.Response(code)
                    ),
                ) as http,
                self.assertRaises(exc),
            ):
                github.fetch(http, "a/b", "activity")
        self.assertEqual(sleep.call_count, 2)

    def test_local_api(self):
        with (
            patch.object(main, "ROOT", self.root),
            patch.dict(os.environ, GITHUB_TOKEN=""),
            TestClient(main.app, base_url="http://localhost") as client,
        ):
            main.app.state.board.worker.join()
            self.assertIn(
                "GITHUB_TOKEN", client.get("/api/dashboard").json()["message"]
            )
            self.assertEqual(client.post("/api/sync").status_code, 403)
            self.assertEqual(
                client.get(
                    "/api/dashboard", headers={"Host": "invalid.test"}
                ).status_code,
                400,
            )
            self.assertTrue(
                client.post("/api/sync", headers={"X-RepoLens": "sync"}).json()[
                    "started"
                ]
            )
