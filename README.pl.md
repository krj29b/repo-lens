# RepoLens

[English](README.md) · **Polski**

Lokalny dashboard dla GitHub.com. FastAPI udostępnia dane z SQLite oraz stronę w Tailwind CSS z wykresami Chart.js. RepoLens wymaga Pythona 3.12 lub nowszego. Przeglądarka pobiera CSS, skrypty, ikony i fonty z lokalnego serwera.

## Pierwsze uruchomienie

Zainstaluj [uv](https://docs.astral.sh/uv/getting-started/installation/), rozpakuj archiwum ZIP i otwórz terminal w katalogu z plikiem `pyproject.toml`. W systemach Linux, macOS i Windows wykonaj te same polecenia.

```sh
uv sync --locked
uv run python main.py
```

`uv sync --locked` tworzy środowisko projektu i instaluje zależności w wersjach zapisanych w `uv.lock`. Przy kolejnych uruchomieniach wystarczy `uv run python main.py`.

Otwórz [http://127.0.0.1:8765](http://127.0.0.1:8765). Domyślny tryb demonstracyjny używa fikcyjnych danych i osobnej bazy `data/demo.sqlite`. Nie łączy się z GitHubem. Serwer zatrzymasz skrótem Ctrl+C.

## Motyw i język

W prawym górnym rogu wybierz **Polski** lub **English**. Przycisk z księżycem lub słońcem przełącza jasny i ciemny motyw. Zmiany działają od razu, zachowują filtr repozytorium i zakres wykresu oraz nie wywołują synchronizacji z GitHubem.

Przy pierwszym otwarciu domyślny język to polski, a motyw odpowiada ustawieniu systemu. Wybory są zapisywane lokalnie w przeglądarce dla bieżącego adresu aplikacji. Jeśli przeglądarka blokuje pamięć lokalną, wybór obowiązuje do przeładowania strony. Język interfejsu wpływa na liczby, daty, wykresy i komunikaty w dashboardzie. Logi i polecenia w terminalu pozostają po polsku.

Przy aktualizacji istniejącej instalacji zachowaj własny plik `repos.yml` i katalog `data/`. Ta wersja nie wymaga migracji bazy danych.

## Własne repozytoria

1. Zatrzymaj serwer. W `repos.yml` wpisz pełne nazwy repozytoriów i wyłącz demo.

```yaml
demo: false
repositories:
  - moj-login/projekt-api
  - moj-login/narzedzia
```

2. Utwórz [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) z datą wygaśnięcia. Wybierz właściciela, **Only select repositories** i wymagane repozytoria. Ustaw wyłącznie **Read-only** dla poniższych uprawnień.

| Uprawnienie repozytorium | Zastosowanie |
| --- | --- |
| Administration | Odsłony, klonowania, źródła i strony |
| Contents | Wydania i załączone pliki |
| Pull requests | Liczba otwartych PR-ów i obliczenie liczby issues |
| Metadata | Domyślne uprawnienie do metadanych i statystyk |

Konto powiązane z tokenem musi mieć dostęp do Insights → Traffic (zwykle rolę co najmniej Write w repozytorium). Sam token pozostaje tylko do odczytu. Organizacja może wymagać zatwierdzenia tokena. Jeden fine-grained PAT jest przypisany do jednego właściciela zasobów. Dla kilku prywatnych organizacji ta wersja wymaga odrębnych katalogów aplikacji i tokenów.

3. Ustaw zmienną środowiskową w terminalu, z którego uruchamiasz aplikację. Wartość wpiszesz w ukrytym polu. Nie zapisuj tokena w YAML ani w historii poleceń.

**Bash**

```bash
read -r -s -p "GitHub token: " GITHUB_TOKEN
echo
export GITHUB_TOKEN
uv run python main.py
unset GITHUB_TOKEN
```

**PowerShell 7**

```powershell
$env:GITHUB_TOKEN = Read-Host "GitHub token" -MaskInput
uv run python main.py
Remove-Item Env:GITHUB_TOKEN
```

Po zmianie listy repozytoriów lub tokena uruchom proces ponownie. RepoLens wykonuje na GitHubie tylko żądania GET. Token pozostaje w procesie serwera, poza bazą i przeglądarką. Lokalny serwer nasłuchuje na 127.0.0.1 bez logowania. Nie wystawiaj go do sieci. Chroń katalog `data`, który zawiera również statystyki prywatnych repozytoriów w postaci jawnej.

## Synchronizacja i historia

Przy starcie FastAPI uruchamia pojedynczy wątek synchronizacji. Interfejs od razu czyta dostępne dane z SQLite i sprawdza postęp co dwie sekundy do zakończenia aktualizacji. Przycisk **Odśwież** rozpoczyna kolejny pobór. Drugie kliknięcie w trakcie pracy nie uruchamia drugiego wątku.

**Najważniejsze ograniczenie** — GitHub oferuje tylko ostatnie 14 dni Traffic. Uruchamiaj aplikację codziennie lub co kilka dni. Po dłuższej przerwie brakujące dni mogą być nie do odzyskania. Wykresy 30 i 90 dni korzystają z lokalnego archiwum. Bez kompletnych danych dla wybranych repozytoriów na wykresie pojawia się przerwa. Bieżący dzień obejmuje tylko czas do ostatniego pomiaru.

Do jednorazowego pobrania bez serwera służy `uv run python main.py --sync-only`. W harmonogramie ustaw główny katalog projektu jako katalog roboczy i zapewnij dostęp do programu `uv` oraz zmiennej `GITHUB_TOKEN`. Program sam nie instaluje harmonogramu. Używaj jednego procesu naraz. Nieudana lub niepełna synchronizacja w tym trybie kończy się kodem błędu.

| Sekcja | Co jest zapisywane i jak czytać wynik |
| --- | --- |
| Ruch | Każdy odczyt aktualizuje dzienne odsłony i klonowania według daty UTC, także korekty w nakładających się oknach. Łączne wartości 14-dniowe pochodzą bezpośrednio z API. Wartości unikalne są osobne dla każdego repozytorium. |
| Źródła i strony | Dwa rankingi top 10 na repozytorium, każdy za ostatnie 14 dni. SQLite przechowuje ostatni odczyt z każdego dnia. Interfejs pokazuje najnowszy ranking. Sumowanie kolejnych rankingów podwajałoby dane. |
| Wydania | Suma download_count wszystkich załączników każdego opublikowanego wydania, w tym pre-release. Rozwiń pliki, by zobaczyć liczniki. Archiwa ZIP/TAR generowane przez GitHuba nie mają licznika. Starsze wydania również są odświeżane. Zmiana to różnica sum względem poprzedniego udanego pomiaru tego wydania. Usunięcie załącznika może obniżyć sumę. |
| Kod | GitHub zwraca wielkość języków w bajtach. Commity i zmiany linii obejmują do 52 ostatnich tygodni statystyk domyślnej gałęzi. GitHub może odmówić wyliczenia zmian linii dla dużych repozytoriów (10 tys. commitów lub więcej). |
| Stan | Gwiazdki, forki, obserwujący, widoczność, archiwizacja, gałąź domyślna i data ostatniego push. GitHub wlicza PR-y do open_issues_count, dlatego dashboard odejmuje otwarte PR-y, jeżeli oba odczyty są dostępne i różnią się czasem o mniej niż pięć minut. |

GitHub nie ma jednego parametru `since` dla wszystkich tych zasobów. Aplikacja używa ETag i If-None-Match dla metadanych, języków i statystyk kodu, gdy serwer zwraca ETag. Dla pozostałych danych pobiera aktualne okno lub liczniki i aktualizuje lokalne rekordy. Na repozytorium przypada zwykle 10 zapytań plus ewentualna paginacja i ponowienia.

Baza `data/repos.sqlite` zachowuje ostatni udany wynik danej sekcji z każdego dnia oraz szeregi dzienne Traffic. Usunięcie repozytorium z YAML ukrywa je i zatrzymuje aktualizację. Historia pozostaje w bazie. Aby wykonać kopię, zatrzymaj aplikację i skopiuj katalog `data`.

## Diagnostyka

- **401** — sprawdź ważność tokena i zmienną środowiskową.
- **403 lub 404** — sprawdź nazwę repozytorium, właściciela tokena, wybrane repozytoria, uprawnienia i zgodę organizacji.
- **202** — GitHub nadal generuje statystyki. Aplikacja ponawia zapytanie po 1 i 3 sekundach. Jeśli to nie wystarczy, wybierz Odśwież później.
- **Limit API** — aplikacja przerywa bieżącą synchronizację. Ponów po odnowieniu limitu.
- **Brak lub błąd danych** — ostatnia poprawna wartość pozostaje widoczna, jeśli była dostępna. Sumy mogą być częściowe lub łączyć odczyty z różnych godzin. W zakładce Repozytoria sprawdzisz ostatni udany odczyt każdej sekcji. Kreska oznacza brak wyniku.

## Rozwój

- `main.py` obsługuje konfigurację, synchronizację, lokalne GET /api/dashboard i POST /api/sync. Ten drugi wymaga nagłówka X-RepoLens o wartości sync.
- `github.py` zawiera klienta REST, a `storage.py` obsługuje SQLite w trybie WAL.
- `index.html`, `static/app.js` i `styles.css` tworzą interfejs. Pliki po kompilacji są dołączone do projektu.
- Słowniki polskie i angielskie znajdziesz w `static/i18n.js`, a obsługę ustawień w `static/preferences.js`.
- Uruchom testy bez tokena poleceniem `uv run python -m unittest discover -s tests -v`.
- Testy ustawień i tłumaczeń uruchomisz poleceniem `node --test tests/preferences.test.cjs` (Node.js 18+).
- Po zmianie klas Tailwind wykonaj `npm ci` i `npm run build`. Node.js jest potrzebny do przebudowy interfejsu i opcjonalnych testów JavaScript.

Dokumentacja GitHuba — [Traffic](https://docs.github.com/en/rest/metrics/traffic) · [Wydania](https://docs.github.com/en/rest/releases/releases) · [Statystyki](https://docs.github.com/en/rest/metrics/statistics) · [Tokeny](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
