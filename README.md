# RepoLens

**English** · [Polski](README.pl.md)

RepoLens is a local dashboard for GitHub.com. FastAPI serves data from SQLite and a web interface built with Tailwind CSS and Chart.js. All you need to run RepoLens is Python 3.11 or later. Your browser loads CSS, scripts, icons, and fonts from the local server.

## Getting started

Extract the ZIP archive, open a terminal in the directory containing `main.py`, and create a Python virtual environment.

**Linux and macOS**

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python main.py
```

**Windows PowerShell**

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py
```

Open [http://127.0.0.1:8765](http://127.0.0.1:8765). RepoLens starts in demo mode by default. It uses fictional data and a separate database at `data/demo.sqlite` and makes no requests to GitHub. Press Ctrl+C to stop the server.

## Theme and language

Choose **Polski** or **English** in the upper-right corner. Use the moon or sun button to switch between light and dark themes. Changes take effect immediately and preserve your repository filter and chart date range. Neither setting triggers a GitHub sync.

On your first visit, the interface opens in Polish and the theme follows your system settings. Your browser saves your preferences locally for the current app address. If your browser blocks local storage, your choices last until you reload the page. The interface language controls number and date formatting, chart labels, and dashboard messages. Terminal logs and prompts remain in Polish.

When upgrading an existing installation, keep your `repos.yml` file and `data/` directory. This version requires no database migration.

## Using your own repositories

1. Stop the server. In `repos.yml`, turn off demo mode and enter the full names of your repositories.

```yaml
demo: false
repositories:
  - my-username/api-project
  - my-username/tools
```

2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with an expiration date. Choose the resource owner, select **Only select repositories**, and pick the repositories you want to track. Grant **Read-only** access for just the permissions listed below.

| Repository permission | What RepoLens uses it for |
| --- | --- |
| Administration | Views, clones, referrers, and popular pages |
| Contents | Releases and release assets |
| Pull requests | Counting open pull requests and calculating the open issue count |
| Metadata | Default access to repository metadata and statistics |

The account associated with the token must have access to **Insights → Traffic**. This usually requires at least the **Write** role on the repository. The token itself stays read-only. Your organization may require token approval. Each fine-grained token is tied to one resource owner. To track private repositories across multiple organizations, this version requires a separate application directory and token for each organization.

3. Set the environment variable in the terminal where you run the app. The prompt hides the token as you type. Keep the token out of YAML files and your command history.

**Bash with the virtual environment active**

```bash
read -r -s -p "GitHub token: " GITHUB_TOKEN
echo
export GITHUB_TOKEN
python main.py
unset GITHUB_TOKEN
```

**PowerShell 7**

```powershell
$env:GITHUB_TOKEN = Read-Host "GitHub token" -MaskInput
.\.venv\Scripts\python.exe main.py
Remove-Item Env:GITHUB_TOKEN
```

Restart the app after changing the repository list or token. RepoLens only sends GET requests to GitHub. The token stays in the server process. RepoLens never stores it in the database or sends it to the browser. The local server listens on 127.0.0.1 without authentication. Do not expose it to the network. Protect the `data` directory because it also stores private repository statistics in plain text.

## Synchronization and history

At startup, FastAPI starts a single sync thread. The dashboard immediately displays available data from SQLite and checks progress every two seconds until the sync finishes. Click **Refresh** to start another sync. Clicking again while a sync is running has no effect.

**GitHub only provides traffic data for the last 14 days.** Run the app daily or every few days. After a longer break, you may be unable to recover missing days. The 30-day and 90-day charts use locally archived data. Charts show a gap for any day with incomplete data across the selected repositories. Today's figures cover only the period up to the latest reading.

Run `python main.py --sync-only` for a one-time sync without starting the server. You can schedule this command locally if the scheduler has access to `GITHUB_TOKEN` and the Python interpreter in your virtual environment. RepoLens does not install a scheduler. Run only one process at a time. In this mode, a failed or incomplete sync returns a nonzero exit code.

| Section | What RepoLens stores and how to interpret it |
| --- | --- |
| Traffic | Each sync updates daily views and clones by UTC date, including corrections for days that overlap with earlier syncs. The 14-day totals come directly from the API. Unique visitor and cloner counts are specific to each repository. |
| Referrers and pages | Each repository has two top 10 lists covering the last 14 days. SQLite stores the last snapshot of each day. The dashboard shows the latest rankings. Adding successive snapshots together would double-count traffic. |
| Releases | RepoLens sums `download_count` across all assets for each published release, including prereleases. Expand the asset list to see individual counts. GitHub provides no counters for automatically generated ZIP/TAR archives. RepoLens also refreshes older releases. The change shown for each release is the difference from its previous successful reading. Deleting an asset can lower the total. |
| Code | GitHub reports the size of each language in bytes. Commit counts and line changes cover up to 52 weeks of recent activity on the default branch. GitHub may decline to calculate line changes for large repositories with 10,000 or more commits. |
| Status | RepoLens tracks stars, forks, watchers, visibility, archive status, the default branch, and the date of the last push. GitHub includes pull requests in `open_issues_count`, so the dashboard subtracts open pull requests when both counts are available and were collected less than five minutes apart. |

GitHub has no single `since` parameter that works across all these resources. For metadata, languages, and code statistics, RepoLens uses `ETag` and `If-None-Match` when the server returns an ETag. For other data, it fetches the latest time window or counters and updates local records. A typical sync makes 10 requests per repository, plus any additional requests for pagination and retries.

The `data/repos.sqlite` database stores the last successful reading for each section each day, along with daily traffic figures. Removing a repository from the YAML file hides it and stops updates while preserving its history. To back up your data, stop the app and copy the `data` directory.

## Troubleshooting

- **401** — Check that the token is valid and the environment variable is set correctly.
- **403 or 404** — Check the repository name, token owner, selected repositories, permissions, and organization approval.
- **202** — GitHub is still generating statistics. RepoLens retries after 1 second and 3 seconds. If the data is still unavailable, click **Refresh** later.
- **API rate limit** — RepoLens stops the current sync. Try again after the limit resets.
- **Missing data or errors** — The dashboard keeps the last successful reading visible when available. Totals may be incomplete or combine readings from different times. Open the **Repositories** tab to check the last successful reading for each section. A dash means no result is available.

## Development

- `main.py` handles configuration, synchronization, and the local endpoints `GET /api/dashboard` and `POST /api/sync`. The latter requires the `X-RepoLens` header with the value `sync`.
- `github.py` contains the REST client, and `storage.py` manages SQLite in WAL mode.
- `index.html`, `static/app.js`, and `styles.css` make up the interface. The project includes the compiled assets.
- The Polish and English translations are in `static/i18n.js`. The preferences logic is in `static/preferences.js`.
- Run the Python tests without a token using `python -m unittest discover -s tests -v`.
- Run the preferences and translation tests with `node --test tests/preferences.test.cjs` (Node.js 18+).
- After changing Tailwind classes, run `npm ci` and `npm run build`. Node.js is required to rebuild the interface and run the optional JavaScript tests.

GitHub documentation — [Traffic](https://docs.github.com/en/rest/metrics/traffic) · [Releases](https://docs.github.com/en/rest/releases/releases) · [Statistics](https://docs.github.com/en/rest/metrics/statistics) · [Tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
