// Fills the Hindi text into the HTML from js/content.js so the page reads
// correctly before scripts run, and checks that nothing is missing.
//   node tools/sync.mjs          write the text into the HTML files
//   node tools/sync.mjs --check  fail if anything is missing or out of date
//   node tools/sync.mjs --check --live   also fail if the desk number is not set
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const live = process.argv.includes("--live");
const load = (file) => vm.runInThisContext(readFileSync(join(rootDir, file), "utf8"));
globalThis.window = globalThis;
load("js/content.js");
load("js/credits.js");
load("js/config.js");
const { t, services, places } = globalThis.PY_CONTENT;
const credits = globalThis.PY_CREDITS;
const config = globalThis.PY_CONFIG;
const problems = [];

const hiKeys = Object.keys(t.hi), enKeys = Object.keys(t.en);
for (const k of hiKeys) if (!(k in t.en)) problems.push(`English text missing for "${k}"`);
for (const k of enKeys) if (!(k in t.hi)) problems.push(`Hindi text missing for "${k}"`);
for (const k of hiKeys) if (/[—–]/.test(t.hi[k] + (t.en[k] || ""))) problems.push(`Dash character in "${k}"`);

// Keys the script builds at run time must exist too.
const need = (k) => { if (!(k in t.hi)) problems.push(`Missing "${k}"`); };
for (const s of services) {
  [`svc.${s.id}`, `bk.people.${s.id}`, `msg.people.${s.id}`, `bk.details.${s.id}`, `bk.ask.${s.id}`, `svcs.${s.id}.t`].forEach(need);
  if (s.span) [`bk.span.${s.id}`, `msg.span.${s.id}`].forEach(need);
  for (const kind of s.kinds) need(`kind.${s.id}.${kind}`);
  const sets = s.sugByKind ? s.kinds.map((k) => s.sugByKind[k]) : [s.sug];
  if (sets.some((x) => !x || x.hi.length !== x.en.length)) problems.push(`Suggestions for "${s.id}" are missing or differ between languages`);
}
for (const p of ["hotel", "tent", "cab", "bike", "bus"]) need(`pt.${p}`);

// Every photograph must name where it is used, in words the credits page can show.
const useLabel = (c, lang) => t[lang][`cr.use.${c.use}`] || places.find((p) => p.id === c.use)?.[lang].n || t[lang][`svcs.${c.use}.t`];
for (const c of credits) if (!useLabel(c, "hi") || !useLabel(c, "en")) problems.push(`Photo credit "${c.use}" has no label`);

const deskSet = /^91[6-9]\d{9}$/.test(String(config.whatsapp).replace(/\D/g, ""));
if (live) {
  if (!deskSet) problems.push('js/config.js: "whatsapp" must be 91 followed by a 10-digit mobile number before going live');
}
if (config.phone && !/^\+91[6-9]\d{9}$/.test(String(config.phone))) problems.push('js/config.js: "phone" should look like +919876543210');
if (String(config.whatsapp || "") !== "" && !deskSet) problems.push('js/config.js: "whatsapp" is set but is not 91 followed by a 10-digit mobile number');

const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const used = new Set();

// The credits are also written into the page itself, so they show without scripts.
const creditsHtml = credits.map((c) =>
  `<div class="credit"><strong>${escape(useLabel(c, "hi"))}</strong>` +
  `<span><a href="${escape(c.page)}" rel="noopener">${escape(c.title)}</a></span>` +
  `<span>${escape(t.hi["cr.by"])}: ${escape(c.author)}. ${escape(t.hi["cr.lic"])}: <a href="${escape(c.licenseUrl)}" rel="noopener license">${escape(c.license)}</a></span></div>`).join("");

for (const file of ["index.html", "privacy.html", "credits.html"]) {
  const path = join(rootDir, file);
  const before = readFileSync(path, "utf8");
  for (const m of before.matchAll(/data-t(?:a|alt|pv)?="([^"]+)"/g)) {
    used.add(m[1]);
    if (!(m[1] in t.hi)) problems.push(`${file}: unknown text key "${m[1]}"`);
  }
  let after = before.replace(/(<[a-z0-9]+\b[^>]*\sdata-t="([^"]+)"[^>]*>)([^<]*)(<)/g, (all, open, key, _old, close) =>
    key in t.hi ? open + escape(t.hi[key]) + close : all);
  after = after.replace(/<!--credits-->[\s\S]*?<!--\/credits-->/, `<!--credits-->${creditsHtml}<!--/credits-->`);
  // Keep search engines away until a real desk number is set.
  after = after.replace(/<meta name="robots" content="[^"]*">/, `<meta name="robots" content="${deskSet ? "index,follow" : "noindex"}">`);
  if (!/<meta name="robots" content="/.test(after)) problems.push(`${file}: robots meta tag is missing`);
  if (after !== before) {
    if (check) problems.push(`${file}: text in the HTML is out of date. Run: node tools/sync.mjs`);
    else { writeFileSync(path, after); console.log(`updated ${file}`); }
  }
}

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`ok: ${hiKeys.length} texts in 2 languages, ${used.size} used directly in the HTML, ${credits.length} photo credits`);
