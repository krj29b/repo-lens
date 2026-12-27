import argparse
import logging
import os
import re
import threading
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

import httpx
import uvicorn
import yaml
from dotenv import dotenv_values
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

import demo
import github
import storage

ROOT = Path(__file__).resolve().parent


def now():
    return datetime.now(UTC)


def read_token(path: Path) -> str:
    """Resolve the token once per sync without modifying the process environment."""
    if token := os.environ.get("GITHUB_TOKEN", "").strip():
        return token
    try:
        with path.open(encoding="utf-8-sig") as file:
            values = dotenv_values(stream=file, interpolate=False)
    except FileNotFoundError:
        return ""
    return (values.get("GITHUB_TOKEN") or "").strip()


def config(path):
    cfg = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(cfg, dict) or type(cfg.get("demo", False)) is not bool:
        raise ValueError("Sprawdź repos.yml, w tym wartość demo (true / false).")
    if cfg.get("demo"):
        return True, list(demo.REPOS)
    names = cfg.get("repositories")
    if (
        not names
        or not isinstance(names, list)
        or not all(
            isinstance(n, str)
            and re.fullmatch(r"[a-zA-Z0-9-]+/[a-zA-Z0-9._-]+", n)
            and n.split("/")[1] not in {".", ".."}
            for n in names
        )
    ):
        raise ValueError(
            "W repos.yml podaj listę repositories w formacie właściciel/repo."
        )
    return False, list(dict.fromkeys(n.lower() for n in names))


class Dashboard:
    def __init__(self, base):
        self.demo, self.names = config(base / "repos.yml")
        self.env_path = base.resolve() / ".env"
        (base / "data").mkdir(exist_ok=True, mode=0o700)
        self.path = base / "data" / ("demo.sqlite" if self.demo else "repos.sqlite")
        with storage.connect(self.path) as db:
            storage.setup(db)
        self.lock = threading.Lock()
        self.message = ""
        self.worker = None
        self.stop = threading.Event()

    def start(self):
        if not self.lock.acquire(blocking=False):
            return False
        self.message = ""
        self.worker = threading.Thread(target=self.run, daemon=True)
        self.worker.start()
        return True

    def run(self):
        try:
            if self.demo:
                with storage.connect(self.path) as db:
                    demo.seed(db, now())
                return
            try:
                token = read_token(self.env_path)
            except (OSError, UnicodeError):
                self.message = (
                    "Nie można odczytać .env. Sprawdź uprawnienia i kodowanie UTF-8."
                )
                return
            if not token:
                self.message = (
                    "Ustaw GITHUB_TOKEN w .env obok main.py lub w środowisku."
                )
                return
            with github.client(token) as http, storage.connect(self.path) as db:
                for name in self.names:
                    for section in github.SECTIONS:
                        if self.stop.is_set():
                            return
                        try:
                            cached = storage.cached(db, name, section)
                            data, validator = github.fetch(http, name, section, cached)
                            with db:
                                storage.save(
                                    db,
                                    name,
                                    section,
                                    data,
                                    now().isoformat(),
                                    validator,
                                )
                        except github.StopSync as exc:
                            self.message = str(exc)
                            return
                        except (
                            github.Unavailable,
                            httpx.HTTPError,
                            ValueError,
                            KeyError,
                            TypeError,
                            IndexError,
                        ) as exc:
                            error = (
                                str(exc)
                                if isinstance(exc, github.Unavailable)
                                else ("Błąd połączenia lub odpowiedzi GitHuba.")
                            )
                            with db:
                                db.execute(
                                    "INSERT OR REPLACE INTO errors VALUES (?,?,?)",
                                    (name, section, error),
                                )
        except Exception:
            logging.getLogger(__name__).exception("Błąd aktualizacji")
            self.message = (
                "Nie udało się dokończyć aktualizacji. Sprawdź log aplikacji."
            )
        finally:
            self.lock.release()

    def snapshot(self):
        running = self.lock.locked()
        today = now().date()
        with storage.connect(self.path) as db:
            db.execute("BEGIN")
            repos = [
                storage.read(db, name, github.SECTIONS, today) for name in self.names
            ]
        return {
            "running": running,
            "message": self.message,
            "demo": self.demo,
            "today": str(today),
            "repos": repos,
        }


@asynccontextmanager
async def lifespan(app):
    board = Dashboard(ROOT)
    app.state.board = board
    board.start()
    yield
    board.stop.set()
    board.worker.join(timeout=2)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])
app.mount("/static", StaticFiles(directory=ROOT / "static"))


@app.middleware("http")
async def local_headers(request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; "
        "base-uri 'none'; form-action 'none'"
    )
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/")
def index():
    return FileResponse(ROOT / "index.html")


@app.get("/api/dashboard")
def dashboard(request: Request):
    return request.app.state.board.snapshot()


@app.post("/api/sync")
def sync(request: Request):
    if request.headers.get("x-repolens") != "sync":
        raise HTTPException(403)
    return {"started": request.app.state.board.start()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Lokalny dashboard repozytoriów GitHub"
    )
    parser.add_argument(
        "--sync-only", action="store_true", help="Pobierz dane i zakończ pracę."
    )
    if parser.parse_args().sync_only:
        board = Dashboard(ROOT)
        board.start()
        board.worker.join()
        if board.message:
            raise SystemExit(board.message)
        problems = [
            f"{repo['name']} · {key} · {message}"
            for repo in board.snapshot()["repos"]
            for key, message in repo["errors"].items()
        ]
        if problems:
            raise SystemExit("\n".join(problems))
        print(f"Zaktualizowano repozytoria: {len(board.names)}.")
    else:
        uvicorn.run(app, host="127.0.0.1", port=8765)
