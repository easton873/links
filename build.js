// Builds dist/index.html from the CSV at $CSV_URL (Node 18+, no dependencies).
const fs = require("fs");

const url = process.env.CSV_URL;
if (!url) { console.error("CSV_URL environment variable is not set"); process.exit(1); }

// Minimal RFC 4180 CSV parser (handles quotes, escaped quotes, newlines in cells).
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ""));
}

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

(async () => {
  const res = await fetch(url);
  if (!res.ok) throw new Error("CSV fetch failed: HTTP " + res.status);
  const rows = parseCsv(await res.text());
  const header = rows.shift().map(h => h.trim().toLowerCase());
  const col = n => { const i = header.indexOf(n); if (i < 0) throw new Error("Missing column: " + n); return i; };
  const [iT, iTitle, iG, iL] = ["timestamp", "title", "group", "link"].map(col);

  const items = rows.map((r, n) => ({
    n,
    time: Date.parse((r[iT] || "").trim()),
    title: (r[iTitle] || "").trim(),
    group: (r[iG] || "").trim() || "Other",
    link: (r[iL] || "").trim(),
  })).filter(x => /^https?:\/\//i.test(x.link)); // only http(s) links

  // Unparseable timestamps sort last, keeping sheet order.
  const key = x => (isNaN(x.time) ? Infinity : x.time);
  items.sort((a, b) => key(a) - key(b) || a.n - b.n);

  // Insertion order of the map = order of each group's earliest entry.
  const groups = new Map();
  for (const x of items) {
    if (!groups.has(x.group)) groups.set(x.group, []);
    groups.get(x.group).push(x);
  }

  let body = "";
  for (const [g, list] of groups) {
    body += `<h2>${esc(g)}</h2>\n<ul>\n`;
    for (const x of list) body += `<li><a href="${esc(x.link)}">${esc(x.title || x.link)}</a></li>\n`;
    body += "</ul>\n";
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Links</title>
</head>
<body>
<h1>Links</h1>
${body}</body>
</html>
`;
  fs.mkdirSync("dist", { recursive: true });
  fs.writeFileSync("dist/index.html", html);
  fs.writeFileSync("dist/CNAME", "links.eastongibson.com\n");
  console.log(`Built ${items.length} links in ${groups.size} groups`);
})().catch(e => { console.error(e.message); process.exit(1); });
