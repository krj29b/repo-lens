"use strict";
// Apply preferences before the stylesheet loads to avoid flashing the wrong theme.
const preferences = (() => {
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  function read(key) {
    try {
      return localStorage.getItem("repolens." + key);
    } catch {
      return null;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem("repolens." + key, value);
    } catch {
      /* The controls still work in memory when storage is disabled. */
    }
  }
  const savedTheme = read("theme");
  root.dataset.theme = ["light", "dark"].includes(savedTheme)
    ? savedTheme
    : system.matches
      ? "dark"
      : "light";
  root.lang = read("language") === "en" ? "en" : "pl";
  return {
    get dark() {
      return root.dataset.theme === "dark";
    },
    get language() {
      return root.lang;
    },
    toggleTheme() {
      root.dataset.theme = this.dark ? "light" : "dark";
      save("theme", root.dataset.theme);
    },
    setLanguage(value) {
      root.lang = value === "en" ? "en" : "pl";
      save("language", root.lang);
    },
  };
})();
