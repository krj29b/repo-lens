"use strict";
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "—").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name) =>
  `<svg aria-hidden="true"><use href="/static/icons.svg#${name}"/></svg>`;
const dot = (color) => `<i class="dot" style="background:${color}"></i>`;
const fmt = (n) => (n == null ? "—" : n.toLocaleString(locale));
const date = (d) =>
  d ? new Date(d).toLocaleDateString(locale, { timeZone: "UTC" }) : "—";
const time = (d) =>
  d
    ? new Date(d).toLocaleString(locale, {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const sum = (values) =>
  values.length ? values.reduce((a, b) => a + b, 0) : null;
const total = (fn) => sum(repos.map(fn).filter((n) => n != null));
const downloads = (r) => r.releases?.reduce((a, b) => a + b.count, 0);
const short = (r) =>
  repos.some((s) => s !== r && s.name.split("/")[1] === r.name.split("/")[1])
    ? r.name
    : r.name.split("/")[1];
let tr, locale, tabs, sections, purple, teal, blue, amber, grid, surface;
let offline = false;
function applyPreferences() {
  locale = preferences.language === "en" ? "en-US" : "pl-PL";
  tr = messages[preferences.language];
  const colors = getComputedStyle(document.documentElement);
  const color = (key) => colors.getPropertyValue("--" + key).trim();
  [purple, teal, blue, amber, grid, surface] = [
    "purple",
    "teal",
    "blue",
    "amber",
    "grid",
    "surface",
  ].map(color);
  Chart.defaults.color = color("axis");
  Chart.defaults.borderColor = grid;
  Chart.defaults.locale = locale;
  $("language").value = preferences.language;
  $("language").setAttribute("aria-label", tr.uiLanguage);
  $("theme").title = preferences.dark ? tr.light : tr.dark;
  $("theme").setAttribute("aria-label", $("theme").title);
  $("theme").innerHTML = icon(preferences.dark ? "Sun" : "Moon");
  $("refresh-label").textContent = tr.refresh;
  $("utc").textContent = tr.utc;
  $("repo").setAttribute("aria-label", tr.repository);
  if ($("repo").options.length) $("repo").options[0].textContent = tr.allRepos;
  if (!state) {
    $("title").textContent = tr.overview;
    $("stamp").textContent = offline ? tr.offline : tr.loading;
  }
  tabs = {
    overview: [tr.overview, "LayoutGrid"],
    traffic: [tr.traffic, "Activity"],
    releases: [tr.releases, "Package"],
    code: [tr.code, "CodeXml"],
    repos: [tr.repos, "BookMarked"],
  };
  sections = {
    meta: tr.status,
    pulls: tr.pullRequests,
    views: tr.views,
    clones: tr.clones,
    paths: tr.pages,
    referrers: tr.sources,
    languages: tr.languages,
    activity: tr.commits,
    frequency: tr.lines,
    releases: tr.releases,
  };
}
const hues = {
  Python: "#497fe3",
  TypeScript: "#7057e6",
  JavaScript: "#f4bd46",
  Rust: "#f58c62",
  Go: "#1cbbab",
  HTML: "#e2779e",
  CSS: "#947bdc",
  Shell: "#8595ad",
};
const langColor = (name, i = 0) =>
  Object.hasOwn(hues, name)
    ? hues[name]
    : [purple, teal, blue, amber, "#e2779e", "#8c9bbb"][i % 6];
let state,
  repos = [],
  charts = [],
  days = 14,
  page = "overview",
  timer;
Chart.defaults.font.family = "Inter, sans-serif";

Chart.defaults.animation = false;
const canvas = (id, name) =>
  `<canvas role="img" aria-label="${esc(name)}" id="${id}"></canvas>`;
function plot(id, type, data, options = {}) {
  charts.push(
    new Chart($(id), {
      type,
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        ...options,
      },
    }),
  );
}
function history(key, n = 14, field = 0) {
  const labels = [],
    data = [];
  for (let i = n - 1; i >= 0; i--) {
    const day = new Date(Date.parse(state.today) - i * 86400000)
      .toISOString()
      .slice(0, 10);
    labels.push(day);
    const values = repos
      .map((r) => r.history[key][day])
      .map((v) => (Array.isArray(v) ? v[field] : v));
    data.push(values.some((v) => v == null) ? null : sum(values));
  }
  return { labels, data };
}
function spark(key, color) {
  const { labels, data } = history(key);
  if (data.filter((v) => v != null).length < 2) return;
  const ctx = $("s-" + key).getContext("2d"),
    fill = ctx.createLinearGradient(0, 0, 0, 48);
  fill.addColorStop(0, color + "40");
  fill.addColorStop(1, color + "01");
  plot(
    "s-" + key,
    "line",
    {
      labels,
      datasets: [
        {
          data,
          borderWidth: 2,
          borderColor: color,
          backgroundColor: fill,
          fill: true,
          pointRadius: 0,
          tension: 0.34,
        },
      ],
    },
    {
      events: [],
      layout: { padding: 3 },
      scales: { x: { display: false }, y: { display: false } },
    },
  );
}
function metrics() {
  const cards = [
    ["views", tr.views, "Eye", purple, total((r) => r.views?.count), tr.last14],
    [
      "clones",
      tr.clones,
      "GitFork",
      teal,
      total((r) => r.clones?.count),
      tr.last14,
    ],
    [
      "releases",
      tr.downloads,
      "Download",
      blue,
      total(downloads),
      tr.allReleases,
    ],
    [
      "meta",
      tr.stars,
      "Star",
      amber,
      total((r) => r.meta?.stargazers_count),
      tr.total,
    ],
  ];
  return `<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">${cards
    .map(
      ([key, label, ic, color, value, note]) =>
        `<section class="card metric">
      <div class="flex items-center gap-2.5 text-[13px] sm:text-sm font-medium text-slate-600"><span class="p-2 rounded-[10px]" style="background:${color}16;color:${color}">${icon(ic)}</span>${label}</div>
      <div class="number">${fmt(value)}</div><div class="muted mt-1">${note}</div>
      <div class="absolute right-4 bottom-5 w-[34%] h-12 hidden sm:block">${canvas("s-" + key, label + " · 14 " + tr.days)}</div>
    </section>`,
    )
    .join("")}</div>`;
}
function linePanel(unique = false) {
  const id = unique ? "unique" : "trend";
  return `<section class="card p-5 sm:p-6">
    <div class="row flex-wrap"><h2>${unique ? tr.uniqueDaily : tr.trafficTitle}</h2>
      <div class="periods flex p-1 bg-[#f3f5f9] rounded-lg">${[14, 30, 90].map((n) => `<button data-days="${n}" class="period ${days === n ? "active" : ""}">${n} ${tr.days}</button>`).join("")}</div>
    </div>
    <div class="flex items-center gap-5 mt-3 mb-5 text-xs text-slate-600"><span>${dot(purple)} &nbsp;${unique ? tr.visitors : tr.views}</span><span>${dot(teal)} &nbsp;${unique ? tr.cloners : tr.clones}</span></div>
    <div class="relative h-[225px]">${canvas(id, tr.dailyTraffic)}</div>
    <p id="${id}note" class="muted"></p></section>`;
}
function linePlot(unique = false) {
  const id = unique ? "unique" : "trend";
  const { labels, data } = history("views", days, +unique),
    clones = history("clones", days, +unique).data;
  if (data.includes(null) || clones.includes(null))
    $(id + "note").textContent = tr.gaps;
  const sets = [data, clones].map((points, i) => {
    const color = i ? teal : purple;
    const gradient = $(id).getContext("2d").createLinearGradient(0, 0, 0, 212);
    gradient.addColorStop(0, color + "32");
    gradient.addColorStop(1, color + "02");
    return {
      data: points,
      label: unique ? [tr.visitors, tr.cloners][i] : [tr.views, tr.clones][i],
      borderColor: color,
      backgroundColor: gradient,
      borderWidth: 2.6,
      fill: true,
      cubicInterpolationMode: "monotone",
      pointHoverRadius: 4,
      pointBackgroundColor: color,
      pointRadius: points.filter((v) => v != null).length === 1 ? 3 : 0,
    };
  });
  plot(
    id,
    "line",
    { labels: labels.map(date), datasets: sets },
    {
      interaction: { intersect: false, mode: "index" },
      scales: {
        x: {
          border: { display: false },
          grid: { display: false },
          ticks: {
            font: { size: 11 },
            padding: 7,
            maxRotation: 0,
            maxTicksLimit: ({ chart }) =>
              Math.max(3, Math.min(9, Math.floor(chart.width / 64))),
            callback: (_, i) =>
              new Date(labels[i]).toLocaleDateString(locale, {
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              }),
          },
        },
        y: {
          beginAtZero: true,
          border: { display: false, dash: [4, 4] },
          grid: { color: grid },
          ticks: {
            font: { size: 11 },
            precision: 0,
            maxTicksLimit: 6,
            padding: 8,
            callback: (v) => fmt(v),
          },
        },
      },
    },
  );
}
function languages() {
  const m = new Map();
  for (const r of repos)
    for (const [k, v] of Object.entries(r.languages || {}))
      m.set(k, (m.get(k) || 0) + v);
  return [...m].sort((a, b) => b[1] - a[1]);
}
const percent = (v, all) =>
  ((100 * v) / all).toLocaleString(locale, { maximumFractionDigits: 1 }) + "%";
function languagePanel() {
  const all = languages(),
    total = sum(all.map((x) => x[1]));
  const langs = all.slice(0, 5);
  if (all.length > 5)
    langs.push([tr.other, sum(all.slice(5).map((x) => x[1]))]);
  return `<section class="card p-5 sm:p-6">
    <div class="row"><h2>${tr.languageTitle}</h2><a href="#code" class="link">${tr.details} ${icon("ArrowRight")}</a></div>
    ${
      !total
        ? '<p class="empty">' + tr.noLanguages + "</p>"
        : `
    <div class="relative w-[156px] h-[156px] mx-auto mt-5 mb-5">
      ${canvas("languages", tr.langChart)}
      <div class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"><strong class="text-2xl tracking-tight">${all.length}</strong><span class="muted">${plural("lang", all.length)}</span></div>
    </div>
    <div class="grid grid-cols-2 gap-y-3 gap-x-6 text-xs">${langs.map(([name, v], i) => `<div class="row gap-1"><span class="flex items-center gap-2 truncate">${dot(langColor(name, i))}${esc(name)}</span><b class="font-medium">${percent(v, total)}</b></div>`).join("")}</div>`
    }
    </section>`;
}
function donut() {
  if (!$("languages")) return;
  const all = languages(),
    rows = all.slice(0, 5);
  if (all.length > 5) rows.push([tr.other, sum(all.slice(5).map((x) => x[1]))]);
  plot(
    "languages",
    "doughnut",
    {
      labels: rows.map((x) => x[0]),
      datasets: [
        {
          data: rows.map((x) => x[1]),
          backgroundColor: rows.map(([name], i) => langColor(name, i)),
          borderWidth: 2,
          borderColor: surface,
          borderRadius: 3,
        },
      ],
    },
    { cutout: "74%" },
  );
}
function table(title, cols, rows, action = "") {
  return `<section class="card"><div class="heading"><h2>${esc(title)}</h2>${action}</div>
  <div class="overflow-x-auto"><table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>
  ${rows.length ? "" : '<div class="empty">' + tr.empty + "</div>"}</div></section>`;
}
function repoName(r) {
  return `<button class="flex items-center gap-2 font-semibold hover:text-indigo-600" title="${esc(r.name)}" data-repo="${esc(r.name)}"><span class="text-slate-400">${icon(r.meta?.visibility === "private" ? "Lock" : "BookMarked")}</span>${esc(short(r))}</button>`;
}
function overview() {
  const rows = [...repos]
    .sort((a, b) => (b.views?.count ?? -1) - (a.views?.count ?? -1))
    .map((r) => {
      const m = r.meta;
      return [
        repoName(r),
        m?.language
          ? `<span class="flex gap-2 items-center">${dot(langColor(m.language))}${esc(m.language)}</span>`
          : "—",
        fmt(r.views?.count),
        fmt(r.clones?.count),
        fmt(downloads(r)),
        fmt(m?.stargazers_count),
        fmt(m?.forks_count),
        time(m?.pushed_at),
      ];
    });
  return (
    metrics() +
    `<div class="grid lg:grid-cols-[1.92fr_1fr] gap-5">${linePanel()}${languagePanel()}</div>` +
    table(
      tr.repos,
      [
        tr.name,
        tr.lang,
        tr.views14,
        tr.clones14,
        tr.downloads,
        tr.stars,
        tr.forks,
        tr.lastPush,
      ],
      rows,
      '<a class="link" href="#repos">' +
        tr.full +
        " " +
        icon("ArrowRight") +
        "</a>",
    )
  );
}
function traffic() {
  const totals = table(
    tr.traffic14,
    [tr.repository, tr.views, tr.uniqueVisitors, tr.clones, tr.uniqueCloners],
    repos.map((r) => [
      repoName(r),
      fmt(r.views?.count),
      fmt(r.views?.uniques),
      fmt(r.clones?.count),
      fmt(r.clones?.uniques),
    ]),
  );
  const tops = ["referrers", "paths"]
    .map((key) =>
      table(
        key === "paths" ? tr.popular : tr.referrers,
        [
          tr.repository,
          key === "paths" ? tr.path : tr.source,
          tr.views,
          tr.uniques,
        ],
        repos.flatMap((r) =>
          (r[key] || []).map((t) => [
            repoName(r),
            `<span title="${esc(t.title || "")}">${esc(t.path ?? t.referrer)}</span>`,
            fmt(t.count),
            fmt(t.uniques),
          ]),
        ),
        '<span class="muted">' + tr.top + "</span>",
      ),
    )
    .join("");
  return (
    totals +
    linePanel() +
    (repos.length === 1
      ? linePanel(true)
      : '<p class="muted">' + tr.selectOne + "</p>") +
    tops
  );
}
function releases() {
  const rows = repos
    .flatMap((r) => (r.releases || []).map((x) => ({ r, x })))
    .sort((a, b) => Date.parse(b.x.date) - Date.parse(a.x.date));
  return (
    table(
      tr.perRelease,
      [tr.repository, tr.tag, tr.published, tr.files, tr.total, tr.change],
      rows.map(({ r, x }) => [
        repoName(r),
        `<a class="link" href="https://github.com/${esc(r.name)}/releases/tag/${encodeURIComponent(x.tag)}" target="_blank" rel="noopener">${esc(x.tag)}${icon("ExternalLink")}</a> ${x.pre ? '<span class="chip">' + tr.pre + "</span>" : ""}`,
        date(x.date),
        x.files.length
          ? `<details><summary>${x.files.length} · ${tr.showFiles}</summary>${x.files.map((a) => `<div class="row py-1">${esc(a.name)} <b>${fmt(a.count)}</b></div>`).join("")}</details>`
          : "0",
        `<b>${fmt(x.count)}</b>`,
        x.delta == null
          ? "—"
          : `<span class="font-medium">${x.delta > 0 ? "+" : ""}${fmt(x.delta)}</span> <span class="muted">${tr.since} ${time(x.since)}</span>`,
      ]),
      '<span class="chip">' +
        fmt(total(downloads)) +
        " " +
        plural("download", total(downloads)) +
        "</span>",
    ) +
    '<p class="muted">' +
    tr.releaseNote +
    "</p>"
  );
}
function code() {
  const langs = languages(),
    bytes = sum(langs.map((x) => x[1]));
  const rows = repos.map((r) => {
    const weeks = r.activity?.slice(-52),
      freq = r.frequency?.slice(-52);
    return [
      repoName(r),
      fmt(weeks?.reduce((a, b) => a + b.total, 0)),
      fmt(freq?.reduce((a, b) => a + b[1], 0)),
      fmt(freq?.reduce((a, b) => a + Math.abs(b[2]), 0)),
      fmt(r.languages && Object.values(r.languages).reduce((a, b) => a + b, 0)),
    ];
  });
  return (
    table(
      tr.codeActivity,
      [tr.repository, tr.commits52, tr.added, tr.deleted, tr.codeBytes],
      rows,
    ) +
    `<section class="card p-6"><h2 class="mb-5">${tr.weekly}</h2><div class="h-[230px]">${canvas("commits", tr.commitsYear)}</div></section>` +
    table(
      tr.langShares,
      [tr.lang, tr.bytes, tr.share, tr.proportion],
      langs.map(([name, v], i) => [
        `<span class="flex items-center gap-2">${dot(langColor(name, i))}${esc(name)}</span>`,
        fmt(v),
        percent(v, bytes),
        `<div class="w-40 bg-slate-100 h-2 rounded-full"><div class="h-full rounded-full" style="background:${langColor(name, i)};width:${(100 * v) / bytes}%"></div></div>`,
      ]),
    )
  );
}
function commits() {
  const weeks = new Map();
  for (const r of repos)
    for (const w of r.activity || [])
      weeks.set(w.week, (weeks.get(w.week) || 0) + w.total);
  const keys = [...weeks.keys()].sort((a, b) => a - b).slice(-52);
  plot(
    "commits",
    "bar",
    {
      labels: keys.map((t) => date(t * 1000)),
      datasets: [
        {
          label: tr.commits,
          data: keys.map((k) => weeks.get(k)),
          backgroundColor: purple,
          borderRadius: 3,
        },
      ],
    },
    {
      scales: {
        x: {
          ticks: {
            maxTicksLimit: ({ chart }) =>
              Math.max(2, Math.min(6, Math.floor(chart.width / 92))),
            maxRotation: 0,
          },
          grid: { display: false },
        },
        y: { beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  );
}
function status() {
  return (
    table(
      tr.repoStatus,
      [
        tr.repository,
        tr.visibility,
        tr.status,
        tr.branch,
        tr.issues,
        tr.prs,
        tr.watchers,
        tr.lastPush,
      ],
      repos.map((r) => {
        const m = r.meta;
        const closeInTime =
          Math.abs(Date.parse(r.stamps.pulls) - Date.parse(r.stamps.meta)) <
          300000;
        const issues =
          closeInTime && !r.errors.pulls && !r.errors.meta
            ? m.open_issues_count - r.pulls
            : null;
        return [
          `<a class="link" href="https://github.com/${esc(r.name)}" target="_blank" rel="noopener">${esc(r.name)} ${icon("ExternalLink")}</a>`,
          esc(
            {
              public: tr.public,
              private: tr.private,
              internal: tr.internal,
            }[m?.visibility],
          ),
          m
            ? m.archived
              ? '<span class="chip">' + tr.archived + "</span>"
              : '<span class="chip bg-emerald-50 text-emerald-700">' +
                tr.active +
                "</span>"
            : "—",
          esc(m?.default_branch),
          fmt(issues < 0 ? null : issues),
          fmt(r.pulls),
          fmt(m?.subscribers_count),
          time(m?.pushed_at),
        ];
      }),
    ) +
    table(
      tr.lastSuccess,
      [tr.repository, ...Object.values(sections)],
      repos.map((r) => [
        repoName(r),
        ...Object.keys(sections).map((k) => time(r.stamps[k])),
      ]),
    )
  );
}
function render() {
  if (!state) return;
  charts.forEach((c) => c.destroy());
  charts = [];
  const hash = location.hash.slice(1);
  page = Object.hasOwn(tabs, hash) ? hash : "overview";
  repos = state.repos.filter(
    (r) => !$("repo").value || r.name === $("repo").value,
  );
  $("nav").innerHTML = Object.entries(tabs)
    .map(
      ([k, [n, ic]]) =>
        `<a href="#${k}" ${k === page ? 'class="active" aria-current="page"' : ""}>${icon(ic)}${n}</a>`,
    )
    .join("");
  $("mode").innerHTML =
    (state.demo
      ? '<span class="chip text-indigo-600 bg-indigo-50">' + tr.demo + "</span>"
      : "") +
    `<span class="hidden xl:flex items-center gap-1.5 text-slate-500">${icon("Database")} ${tr.local}</span>`;
  $("title").textContent = tabs[page][0];
  document.title = tabs[page][0] + " · RepoLens";
  const stamp = repos
    .flatMap((r) => Object.values(r.stamps))
    .sort()
    .at(-1);
  $("stamp").innerHTML = state.running
    ? icon("RefreshCw") + tr.updating
    : stamp
      ? dot(
          state.message || repos.some((r) => Object.keys(r.errors).length)
            ? amber
            : teal,
        ) +
        tr.lastSync +
        " · " +
        time(stamp)
      : tr.noData;
  if (offline) $("stamp").textContent = tr.offline;
  $("refresh").disabled = state.running && !offline;
  $("refresh")
    .querySelector("svg")
    .classList.toggle("animate-spin", state.running && !offline);
  const errors = repos.flatMap((r) =>
    Object.entries(r.errors).map(
      ([k, v]) =>
        esc(r.name) + " · " + esc(sections[k]) + " · " + esc(serverMessage(v)),
    ),
  );
  $("warnings").innerHTML =
    errors.length || state.message
      ? `<div class="mb-5 p-4 bg-amber-50 text-amber-900 text-sm rounded-xl border border-amber-200">${esc(serverMessage(state.message))}
   ${errors.length ? `<details><summary>${tr.errors} · ${fmt(errors.length)}</summary>${errors.join("<br>")}</details>` : ""}</div>`
      : "";
  $("content").innerHTML = { overview, traffic, releases, code, repos: status }[
    page
  ]();
  if (page === "overview") {
    linePlot();
    donut();
    [
      ["views", purple],
      ["clones", teal],
      ["releases", blue],
      ["meta", amber],
    ].forEach((args) => spark(...args));
  } else if (page === "traffic") {
    linePlot();
    if (repos.length === 1) linePlot(true);
  } else if (page === "code") commits();
}
async function load(refresh = false) {
  clearTimeout(timer);
  try {
    if (refresh) {
      $("refresh").disabled = true;
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "X-RepoLens": "sync" },
      });
      if (!res.ok) throw Error();
    }
    const res = await fetch("/api/dashboard");
    if (!res.ok) throw Error();
    const next = await res.json();
    if (
      !state ||
      next.repos.map((r) => r.name).join() !=
        state.repos.map((r) => r.name).join()
    ) {
      $("repo").innerHTML =
        '<option value="">' +
        tr.allRepos +
        "</option>" +
        next.repos.map((r) => `<option>${esc(r.name)}</option>`).join("");
    }
    state = next;
    offline = false;
  } catch {
    offline = true;
    $("refresh").querySelector("svg").classList.remove("animate-spin");
    $("stamp").textContent = tr.offline;
    $("refresh").disabled = false;
    return;
  }
  render();
  if (state.running) timer = setTimeout(() => load(), 2000);
}
$("repo").onchange = render;
$("refresh").onclick = () => load(true);
window.onhashchange = () => {
  render();
  scrollTo(0, 0);
};
$("content").onclick = (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  if (el.dataset.days) {
    days = +el.dataset.days;
    render();
  }
  if (el.dataset.repo) {
    $("repo").value = el.dataset.repo;
    render();
    scrollTo(0, 0);
  }
};
function updatePreferences() {
  applyPreferences();
  render();
}
$("language").onchange = (e) => {
  preferences.setLanguage(e.target.value);
  updatePreferences();
};
$("theme").onclick = () => {
  preferences.toggleTheme();
  updatePreferences();
};
applyPreferences();
load();
