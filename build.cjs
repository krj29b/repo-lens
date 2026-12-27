const fs = require("node:fs");
const icons = require("lucide").icons;
const files = {
  "chart.js/dist/chart.umd.js": "chart.js",
  "chart.js/LICENSE.md": "Chart-LICENSE.md",
  "lucide/LICENSE": "Lucide-LICENSE.txt",
  "@fontsource-variable/inter/LICENSE": "Inter-LICENSE.txt",
  "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2":
    "latin.woff2",
  "@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2":
    "ext.woff2",
};
for (const [src, dest] of Object.entries(files))
  fs.copyFileSync("node_modules/" + src, "static/" + dest);
const names =
  "GitFork GitBranch GitPullRequest RefreshCw Database Zap Eye Users Download Star Box CodeXml BookMarked LayoutGrid ChartNoAxesCombined Activity Package ChevronDown ArrowUpRight ArrowRight ExternalLink Lock LockKeyhole Globe CircleAlert Check CircleCheck Clock Clock3 Layers Files FolderGit2 Menu Tag MousePointerClick Copy Terminal TrendingUp GitCommitHorizontal Radio Server Info Moon Sun".split(
    " ",
  );
let svg = '<svg xmlns="http://www.w3.org/2000/svg">';
for (const n of names) {
  svg += '<symbol id="' + n + '" viewBox="0 0 24 24">';
  for (const [tag, attrs] of icons[n][2]) {
    const attributes = Object.entries(attrs)
      .map(([k, v]) => k + '="' + v + '"')
      .join(" ");
    svg += "<" + tag + " " + attributes + "/>";
  }
  svg += "</symbol>";
}
fs.writeFileSync("static/icons.svg", svg + "</svg>");
