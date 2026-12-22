// End-to-end check of the request flow in a real browser.
// Needs playwright-core and a Chromium build:
//   npm i --no-save playwright-core
//   python3 -m http.server 4173 --bind 127.0.0.1   (from the project folder)
//   CHROME=/path/to/chrome node tools/flow-test.mjs
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const exe = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const base = process.env.BASE || "http://127.0.0.1:4173/";
const csp = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")).headers[0].headers.find(h => h.key === "Content-Security-Policy").value;
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  -> " + extra)); };

const browser = await chromium.launch({ executablePath: exe });
async function ctxPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "Asia/Kolkata", ...opts.ctx });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  page.on("pageerror", e => errs.push("PAGEERROR " + e.message));
  // Serve HTML with the production CSP so violations show up here.
  await page.route(/\/(index\.html|privacy\.html|credits\.html)?(\?.*)?$/, async route => {
    const r = await route.fetch();
    await route.fulfill({ response: r, headers: { ...r.headers(), "content-security-policy": csp } });
  });
  if (opts.config) await page.route("**/js/config.js", route => route.fulfill({ contentType: "text/javascript", body: "window.PY_CONFIG=" + JSON.stringify(opts.config) + ";" }));
  await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return { opener: null }; }; });
  return { ctx, page, errs };
}
const lastUrl = (page) => page.evaluate(() => window.__opened[window.__opened.length - 1]);
const decode = (u) => decodeURIComponent(u.split("?text=")[1]);

// ---- 1. Default (no desk number), Hindi, phone ----
{
  const { ctx, page, errs } = await ctxPage();
  await page.goto(base, { waitUntil: "networkidle" });
  ok(await page.evaluate(() => document.documentElement.lang) === "hi", "default language is Hindi");
  ok((await page.textContent("h1")).includes("संगम"), "Hindi headline shown");
  ok(await page.isHidden("#openMy"), "My requests hidden for a first-time visitor");
  ok(await page.isHidden(".bar .call-link") && await page.isHidden(".bar .wa-link"), "call/WhatsApp bar buttons hidden with no numbers set");
  ok(await page.getAttribute(".bar", "data-away") === "true", "phone bar hidden while request card is on screen");
  const tomorrow = await page.evaluate(() => { const n = new Date(); const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); });
  ok(await page.inputValue("#qDate") === tomorrow, "date defaults to tomorrow", await page.inputValue("#qDate"));
  ok((await page.textContent("#melaCount")).match(/^\d+ दिन बाकी$/) !== null, "mela countdown", await page.textContent("#melaCount"));
  ok(await page.locator("#snanList button").count() === 6 && await page.locator("#placeList article").count() === 8 && await page.locator("#roadList li").count() === 5, "6 bathing days, 8 places, 5 road rows drawn");

  // hero card: choose cab, 4 people, open sheet
  await page.locator('input[name="qsvc"][value="cab"]').check({ force: true });
  await page.click('#request [data-step="1"]'); await page.click('#request [data-step="1"]');
  await page.click("#request .request-go");
  ok(await page.evaluate(() => document.querySelector("#bookDlg").open), "sheet opens from hero card");
  ok(await page.locator('input[name="svc"][value="cab"]').isChecked(), "service carried into sheet");
  ok(await page.textContent('#bookDlg [data-val="people"]') === "4", "people carried into sheet");
  ok(await page.locator("#kindChips .chip").count() === 3, "cab shows 3 kinds");
  ok(await page.isHidden("#spanSet"), "nights/days hidden for cab");
  ok(await page.isVisible("#bookDlg [data-nodesk]"), "notice shown when desk number is not set");

  // empty submit
  await page.click('#bookForm button[type="submit"]');
  ok(await page.isVisible("#errName") && await page.evaluate(() => document.activeElement.id) === "bName", "empty name: message shown and field focused");
  ok((await page.evaluate(() => window.__opened.length)) === 0, "nothing sent on invalid form");

  // bad alt number + past date
  await page.fill("#bName", "  राम   कुमार ");
  await page.fill("#bAlt", "12345");
  await page.fill("#bDate", "2020-01-01");
  await page.click('#bookForm button[type="submit"]');
  ok(await page.isVisible("#errAlt") && await page.isVisible("#errDate") && await page.isHidden("#errName"), "bad number and past date rejected, name accepted");

  await page.fill("#bAlt", "");
  await page.click('#bookDlg [data-day="1"]');
  await page.locator('#kindChips input[value="out"]').check({ force: true });
  await page.fill("#bDetails", "प्रयागराज से वाराणसी & वापसी #1");
  await page.click('#bookForm button[type="submit"]');
  const u = await lastUrl(page);
  ok(typeof u === "string" && u.startsWith("https://wa.me/?text="), "opens WhatsApp link without a number when none is set", String(u).slice(0, 60));
  const msg = decode(u);
  console.log("---- message ----\n" + msg + "\n-----------------");
  ok(/रिक्वेस्ट: PY-[2-9A-Z]{5}/.test(msg) && msg.includes("सेवा: कैब (शहर से बाहर)") && msg.includes("लोग: 4") && msg.includes("नाम: राम कुमार") && msg.includes("& वापसी #1") && !msg.includes("रात") && !msg.includes("दूसरा नंबर"), "message has ref, service, people, tidy name, details; no nights, no empty number");
  ok(await page.isVisible("#bookDone") && await page.isHidden("#bookForm"), "confirmation panel replaces the form");
  const ref = await page.textContent("#doneRef");
  ok(msg.includes(ref), "reference on screen matches the message", ref);
  ok(await page.getAttribute("#doneAgain", "href") === u, "Open WhatsApp again link is the same message");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("py_requests")));
  ok(saved.length === 1 && saved[0].ref === ref && !("name" in saved[0]) && !("alt" in saved[0]) && !("details" in saved[0]), "saved on phone without name, number or details", JSON.stringify(saved));
  ok(await page.inputValue("#bName") === "", "name cleared after sending (shared phones)");
  await page.click("#bookDone .done-actions [data-close]");
  ok(!(await page.evaluate(() => document.querySelector("#bookDlg").open)), "sheet closes");

  // my requests
  ok(await page.isVisible("#openMy") && (await page.textContent("#myCount")) === "1", "My requests appears with count 1");
  await page.click("#openMy");
  ok(await page.locator("#myList li").count() === 1 && (await page.textContent("#myList li")).includes(ref), "saved request listed");
  await page.click("#myList .my-follow");
  ok(decode(await lastUrl(page)).includes(ref), "follow-up message carries the reference");
  page.once("dialog", d => d.accept());
  await page.click("#myClear");
  ok(await page.locator("#myList li").count() === 0 && await page.isVisible("#myEmpty") && await page.evaluate(() => localStorage.getItem("py_requests")) === "[]", "clear list empties it");
  await page.click("#myDlg .x");

  // bathing day -> stay request on that date
  await page.locator("#snanList button").nth(2).click();
  ok(await page.inputValue("#bDate") === "2027-02-06" && await page.locator('input[name="svc"][value="stay"]').isChecked() && await page.isVisible("#spanSet"), "Mauni Amavasya button opens a stay request for 6 Feb 2027");
  ok(await page.isVisible("#bookForm") && await page.isHidden("#bookDone"), "sheet is back on the form, not the old confirmation");
  await page.click("#bookDlg .sheet-form .x");
  // place -> cab with details
  await page.locator("#placeList .place-cab").nth(3).click();
  ok(await page.locator('input[name="svc"][value="cab"]').isChecked() && (await page.inputValue("#bDetails")).includes("आनंद भवन"), "place button prefills a cab request", await page.inputValue("#bDetails"));
  await page.click("#bookDlg .sheet-form .x");
  // road -> outstation
  await page.locator("#roadList .road-cab").first().click();
  ok(await page.locator('#kindChips input[value="out"]').isChecked() && (await page.inputValue("#bDetails")).includes("वाराणसी"), "road row prefills an out-of-city cab request");
  await page.click("#bookDlg .sheet-form .x");

  // language
  await page.click('.lang-btn[data-lang="en"]');
  ok((await page.textContent("h1")).startsWith("Coming to the Sangam") && await page.evaluate(() => document.documentElement.lang) === "en" && (await page.title()).startsWith("Prayag Yatra"), "switch to English updates headline, lang and title");
  ok((await page.textContent("#melaCount")).match(/^\d+ days to go$/) !== null && (await page.textContent("#snanList li:nth-child(3)")).includes("Mauni Amavasya"), "dynamic lists follow the language");
  const untranslated = await page.evaluate(() => [...document.querySelectorAll("main *, footer *, header *")].filter(n => n.children.length === 0 && /[ऀ-ॿ]/.test(n.textContent) && !n.closest("[lang=hi]")).map(n => n.textContent.slice(0, 30)));
  ok(untranslated.length === 0, "no Hindi left on the English page", JSON.stringify(untranslated));
  await page.reload({ waitUntil: "networkidle" });
  ok(await page.evaluate(() => document.documentElement.lang) === "en", "language choice remembered after reload");

  // partner
  await page.click("#openPartner");
  await page.click('#partnerForm button[type="submit"]');
  ok(await page.isVisible("#errPName"), "partner: name required");
  await page.fill("#pName", "Sangam Guest House");
  await page.locator('input[name="ptype"][value="tent"]').check({ force: true });
  await page.click('#partnerForm button[type="submit"]');
  const pm = decode(await lastUrl(page));
  ok(pm.includes("Business: Tents") && pm.includes("Name: Sangam Guest House") && pm.includes("Area: Prayagraj"), "partner message built", pm);

  ok(errs.length === 0, "no console errors or CSP violations", errs.join(" | "));
  await ctx.close();
}

// ---- 2. Desk numbers set ----
{
  const { ctx, page, errs } = await ctxPage({ config: { whatsapp: "+91 98765-43210", phone: "+91 98765 43210", defaultLang: "en", look: "mela" } });
  await page.goto(base, { waitUntil: "networkidle" });
  ok(await page.evaluate(() => document.documentElement.lang) === "en" && await page.evaluate(() => document.documentElement.dataset.look) === "mela", "config sets default language and look");
  await page.evaluate(() => window.scrollTo(0, 2500)); await page.waitForTimeout(400);
  ok(await page.getAttribute(".bar", "data-away") === "false" && await page.isVisible(".bar .call-link") && await page.isVisible(".bar .wa-link"), "phone bar shows Call and WhatsApp after scrolling");
  ok(await page.getAttribute(".bar .call-link", "href") === "tel:+919876543210" && (await page.getAttribute(".bar .wa-link", "href")).startsWith("https://wa.me/919876543210?text="), "numbers cleaned into tel: and wa.me links");
  await page.click(".bar .bar-main");
  ok(await page.isHidden("#bookDlg [data-nodesk]"), "no-desk notice hidden when number is set");
  await page.fill("#bName", "Asha"); await page.fill("#bAlt", "9876543210");
  await page.click('#bookForm button[type="submit"]');
  const u = await lastUrl(page); const msg = decode(u);
  ok(u.startsWith("https://wa.me/919876543210?text=") && msg.includes("Other number: 9876543210") && msg.includes("Nights: 1") && msg.includes("Service: Stay (Any)"), "request goes to the desk number", msg);
  ok(await page.isVisible("#bookDone .call-link"), "Call and ask offered after sending");
  ok(errs.length === 0, "no console errors (configured)", errs.join(" | "));
  await ctx.close();
}

// ---- 3. Other pages, old data cleanup, dates ----
{
  const { ctx, page, errs } = await ctxPage();
  await page.addInitScript(() => { try { if (!sessionStorage.seeded) { localStorage.setItem("py_demo_bookings", '[{"name":"x","phone":"9"}]'); localStorage.setItem("py_requests", "not json"); sessionStorage.seeded = 1; } } catch (e) {} });
  await page.goto(base, { waitUntil: "networkidle" });
  ok(await page.evaluate(() => localStorage.getItem("py_demo_bookings")) === null, "old demo data with names and phones is removed");
  ok(await page.isHidden("#openMy"), "corrupt saved list is ignored");
  await page.goto(base + "credits.html", { waitUntil: "networkidle" });
  ok(await page.locator("#creditList .credit").count() === 14 && (await page.textContent("h1")) === "तस्वीरों का श्रेय", "credits page lists 14 photographs");
  const links = await page.evaluate(() => [...document.querySelectorAll("#creditList a")].map(a => a.href));
  ok(links.every(h => h.startsWith("https://commons.wikimedia.org/") || h.startsWith("https://creativecommons.org/")), "credit links go to Commons and licence pages");
  await page.goto(base + "privacy.html", { waitUntil: "networkidle" });
  ok(await page.locator(".page-body p").count() === 6 && (await page.title()).includes("आपकी जानकारी"), "privacy page renders");
  ok(errs.length === 0, "no console errors (pages)", errs.join(" | "));
  await ctx.close();
}
{
  const { ctx, page } = await ctxPage();
  await page.clock.install({ time: new Date("2027-02-08T09:00:00+05:30") });
  await page.goto(base, { waitUntil: "networkidle" });
  const dis = await page.evaluate(() => [...document.querySelectorAll("#snanList button")].map(b => b.disabled));
  ok(JSON.stringify(dis) === "[true,true,true,false,false,false]" && (await page.textContent("#melaCount")) === "मेला चल रहा है", "on 8 Feb 2027: past days disabled, mela shown as on", JSON.stringify(dis));
  await ctx.close();
}
{
  const { ctx, page } = await ctxPage();
  await page.clock.install({ time: new Date("2027-03-07T09:00:00+05:30") });
  await page.goto(base, { waitUntil: "networkidle" });
  ok(await page.isHidden("#mela"), "day after the mela ends the band is removed");
  await ctx.close();
}
{
  const { ctx, page } = await ctxPage();
  await page.clock.install({ time: new Date("2027-01-14T23:30:00+05:30") });
  await page.goto(base, { waitUntil: "networkidle" });
  ok((await page.textContent("#melaCount")) === "कल से शुरू", "eve of the mela says it starts tomorrow", await page.textContent("#melaCount"));
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
