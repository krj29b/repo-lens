const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load(storage, systemDark) {
  const root = { dataset: {} };
  const ctx = vm.createContext({
    localStorage: storage,
    document: { documentElement: root },
    matchMedia: () => ({ matches: systemDark }),
  });
  const run = (script) => vm.runInContext(script, ctx);
  for (const file of ["preferences.js", "i18n.js"]) {
    run(fs.readFileSync(path.join(__dirname, "../static", file), "utf8"));
  }
  run("let locale = preferences.language, tr = messages[locale]");
  return { root, run };
}

test("Stored preferences override system defaults on reload", () => {
  const entries = new Map();
  const storage = {
    getItem: (key) => entries.get(key),
    setItem: (key, v) => entries.set(key, v),
  };
  const first = load(storage, true);
  assert.equal(first.root.lang, "pl");
  assert.equal(first.root.dataset.theme, "dark");
  first.run('preferences.toggleTheme(); preferences.setLanguage("en")');
  const second = load(storage, true);
  assert.equal(second.root.lang, "en");
  assert.equal(second.root.dataset.theme, "light");
  assert.equal(second.run('plural("lang", 1)'), "language");
  assert.equal(second.run('plural("lang", 5)'), "languages");
  assert.match(
    second.run('serverMessage("GitHub odrzucił token (401).")'),
    /rejected/,
  );
});

test("Controls work when storage is blocked", () => {
  const blocked = () => {
    throw Error("blocked");
  };
  const { root, run } = load({ getItem: blocked, setItem: blocked }, false);
  assert.equal(root.dataset.theme, "light");
  run('preferences.toggleTheme(); preferences.setLanguage("en")');
  assert.equal(root.lang, "en");
  assert.equal(root.dataset.theme, "dark");
});

test("Catalog parity and Polish plurals", () => {
  const { run } = load({}, false);
  assert.deepEqual(
    run("Object.keys(messages.pl).sort()"),
    run("Object.keys(messages.en).sort()"),
  );
  assert.equal(run('plural("download",1)'), "pobranie");
  assert.equal(run('plural("download",12)'), "pobrań");
  assert.equal(run('plural("download",22)'), "pobrania");
});
