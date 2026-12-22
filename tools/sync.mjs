// Fills the Hindi text into the HTML from js/content.js so the page reads
// correctly before scripts run, and checks that nothing is missing.
//   node tools/sync.mjs          write the text into the HTML files
//   node tools/sync.mjs --check  fail if anything is missing or out of date
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
vm.runInThisContext(readFileSync(join(rootDir, "js/content.js"), "utf8"));
const { t, services } = globalThis.PY_CONTENT;
const problems = [];

const hiKeys = Object.keys(t.hi), enKeys = Object.keys(t.en);
for (const k of hiKeys) if (!(k in t.en)) problems.push(`English text missing for "${k}"`);
for (const k of enKeys) if (!(k in t.hi)) problems.push(`Hindi text missing for "${k}"`);
for (const k of hiKeys) if (/[—–]/.test(t.hi[k] + (t.en[k] || ""))) problems.push(`Dash character in "${k}"`);

// Keys the script builds at run time must exist too.
for (const s of services) {
  for (const k of [`svc.${s.id}`, `bk.people.${s.id}`, `msg.people.${s.id}`, `bk.details.${s.id}`, `svcs.${s.id}.t`]) if (!(k in t.hi)) problems.push(`Missing "${k}"`);
  if (s.span) for (const k of [`bk.span.${s.id}`, `msg.span.${s.id}`]) if (!(k in t.hi)) problems.push(`Missing "${k}"`);
  for (const kind of s.kinds) if (!(`kind.${s.id}.${kind}` in t.hi)) problems.push(`Missing "kind.${s.id}.${kind}"`);
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const used = new Set();

for (const file of ["index.html", "privacy.html", "credits.html"]) {
  const path = join(rootDir, file);
  const before = readFileSync(path, "utf8");
  for (const m of before.matchAll(/data-t(?:a|p|alt)?="([^"]+)"/g)) {
    used.add(m[1]);
    if (!(m[1] in t.hi)) problems.push(`${file}: unknown text key "${m[1]}"`);
  }
  const after = before.replace(/(<[a-z0-9]+\b[^>]*\sdata-t="([^"]+)"[^>]*>)([^<]*)(<)/g, (all, open, key, _old, close) =>
    key in t.hi ? open + escape(t.hi[key]) + close : all);
  if (after !== before) {
    if (check) problems.push(`${file}: Hindi text in the HTML is out of date. Run: node tools/sync.mjs`);
    else { writeFileSync(path, after); console.log(`updated ${file}`); }
  }
}

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: ${hiKeys.length} texts in 2 languages, ${used.size} used directly in the HTML`);
