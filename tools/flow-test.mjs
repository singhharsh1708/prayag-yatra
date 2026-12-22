// End-to-end check of the site in a real browser.
// Needs playwright-core and a Chromium build:
//   npm i --no-save playwright-core
//   python3 -m http.server 4173 --bind 127.0.0.1   (from the project folder)
//   CHROME=/path/to/chrome node tools/flow-test.mjs
// The clock is frozen at 22 December 2026 unless a case says otherwise, so the
// results do not change as real dates pass.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const exe = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const base = process.env.BASE || "http://127.0.0.1:4173/";
const csp = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")).headers[0].headers.find((h) => h.key === "Content-Security-Policy").value;
const NOW = "2026-12-22T10:00:00+05:30";
const KEY = "prayag-yatra:requests";

let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  -> " + extra)); };

const browser = await chromium.launch({ executablePath: exe });

async function open(opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 390, height: opts.height || 800 },
    deviceScaleFactor: 1, isMobile: !opts.desktop, hasTouch: !opts.desktop,
    timezoneId: opts.zone || "Asia/Kolkata", locale: "en-IN",
    javaScriptEnabled: opts.noJs ? false : true,
    permissions: opts.noJs ? [] : ["clipboard-read", "clipboard-write"]
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push("PAGEERROR " + e.message));
  // Serve the pages with the production header too, so any violation shows up here.
  await page.route(/\/(index\.html|privacy\.html|credits\.html)?(\?.*)?$/, async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, headers: { ...r.headers(), "content-security-policy": csp } });
  });
  await page.route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>wa</title>" }));
  if (opts.config) await page.route("**/js/config.js", (route) => route.fulfill({ contentType: "text/javascript", body: "window.PY_CONFIG=" + JSON.stringify(opts.config) + ";" }));
  if (!opts.noJs) {
    await page.clock.install({ time: new Date(opts.now || NOW) });
    await page.addInitScript((mode) => {
      window.__opened = [];
      if (mode !== "real") window.open = (u) => { window.__opened.push(u); return mode === "blocked" ? null : { opener: null }; };
    }, opts.popup || "stub");
    if (opts.seed) await page.addInitScript(([key, value]) => { if (!sessionStorage.seeded) { localStorage.setItem(key, value); sessionStorage.seeded = "1"; } }, [KEY, opts.seed]);
    if (opts.init) await page.addInitScript(opts.init);
  }
  await page.goto(base + (opts.url || ""), { waitUntil: "networkidle" });
  return { ctx, page, errs };
}
const lastUrl = (page) => page.evaluate(() => window.__opened[window.__opened.length - 1]);
const decode = (u) => decodeURIComponent(u.split("?text=")[1]);
const dlgOpen = (page, id) => page.evaluate((i) => document.querySelector(i).open, id);
const send = (page) => page.click('#bookForm button[type="submit"]');
const closeBook = async (page) => { await page.evaluate(() => document.querySelector("#bookDlg").close()); await page.waitForTimeout(60); };
const savedOne = (over = {}) => JSON.stringify([{ ref: "PY-ABCDE", svc: "cab", kind: "out", date: "2026-12-28", people: 4, span: 1, at: Date.parse(NOW), ...over }]);

// ---- 1. Hindi, phone, no desk number: the whole request flow ----
{
  const { ctx, page, errs } = await open();
  ok(await page.evaluate(() => document.documentElement.lang) === "hi" && (await page.textContent("h1")) === "संगम आ रहे हैं?", "Hindi by default, short headline");
  ok(await page.isHidden("#openMy"), "My requests hidden for a first-time visitor");
  ok(await page.isHidden(".bar .call-link") && await page.isHidden(".bar .wa-link") && await page.isHidden(".request .also-call"), "no call or WhatsApp shortcuts while numbers are unset");
  ok(await page.getAttribute(".bar", "data-away") === "true", "phone bar stays away while the request card is on screen");
  ok(await page.inputValue("#qDate") === "2026-12-23", "date defaults to tomorrow", await page.inputValue("#qDate"));
  ok((await page.textContent("#melaCount")) === "24 दिन बाकी", "mela countdown", await page.textContent("#melaCount"));
  ok(await page.locator("#snanList button").count() === 6 && await page.locator("#placeList article").count() === 8 && await page.locator("#roadList li").count() === 5, "6 bathing days, 8 places, 5 road rows");

  await page.locator('input[name="qsvc"][value="cab"]').check({ force: true });
  await page.click('#request [data-step="1"]'); await page.click('#request [data-step="1"]');
  await page.click("#request .request-go");
  ok(await dlgOpen(page, "#bookDlg") && await page.locator('input[name="svc"][value="cab"]').isChecked() && (await page.textContent('#bookDlg [data-val="people"]')) === "4", "sheet opens with the service and count from the card");
  ok(await page.locator("#kindChips .chip").count() === 3 && await page.isHidden("#spanSet"), "cab: 3 kinds, no nights");
  const box = await page.locator('#bookForm button[type="submit"]').boundingBox();
  const note = await page.locator("#bookForm [data-nodesk]").boundingBox();
  ok(note && box && note.y + note.height <= box.y + 1 && box.y + box.height <= 800, "preview notice sits right above a visible Open WhatsApp button", JSON.stringify({ note, box }));
  ok((await page.textContent("#bDetailsLbl")) === "कहाँ से कहाँ जाना है?" && await page.locator("#sugChips button").count() === 2, "cab asks where, with one-tap answers");
  ok((await page.getAttribute('#bookDlg .stepper[data-key="people"] [data-step="1"]', "aria-label")) === "कितने लोग? बढ़ाएँ", "stepper buttons say what they change");

  // per-service counts
  await page.locator('input[name="svc"][value="bike"]').check({ force: true });
  ok((await page.textContent('#bookDlg [data-val="people"]')) === "1" && await page.isVisible("#spanSet"), "switching to bike does not turn 4 people into 4 bikes");
  await page.locator('input[name="svc"][value="cab"]').check({ force: true });
  ok((await page.textContent('#bookDlg [data-val="people"]')) === "4", "cab count is kept");

  // validation
  await page.click("#bExtra summary");
  await page.fill("#bAlt", "12345");
  await page.fill("#bDate", "2020-01-01");
  await send(page);
  ok(await page.isVisible("#errAlt") && await page.isVisible("#errDate") && (await page.evaluate(() => window.__opened.length)) === 0, "bad number and past date are refused, nothing opens");
  await page.click('#bookDlg [data-day="1"]');
  ok(await page.isHidden("#errDate") && (await page.textContent("#bDateRead")).includes("बुधवार, 23 दिसंबर 2026"), "picking Tomorrow clears the error and shows the date in words", await page.textContent("#bDateRead"));

  await page.fill("#bAlt", "+91 98765 43210");
  await page.fill("#bName", "  राम   कुमार ");
  await page.locator("#sugChips button").first().click();
  await page.locator('#kindChips input[value="out"]').check({ force: true });
  ok((await page.textContent("#sugChips")).includes("प्रयागराज से वाराणसी") && !(await page.textContent("#sugChips")).includes("जंक्शन से संगम") && await page.locator('#sugChips [aria-pressed="true"]').count() === 0, "out-of-city cab offers out-of-city routes, and the local pick is dropped");
  await page.fill("#bDetails", "& वापसी #1 100% +2");
  await page.locator("#sugChips button").first().click();
  ok(await page.inputValue("#bDetails") === "& वापसी #1 100% +2" && await page.getAttribute("#sugChips button", "aria-pressed") === "true", "tapping an answer leaves what was typed alone");
  await send(page);
  const u = await lastUrl(page);
  ok(typeof u === "string" && u.startsWith("https://wa.me/?text="), "opens WhatsApp", String(u).slice(0, 60));
  const msg = decode(u);
  console.log("---- message ----\n" + msg + "\n-----------------");
  ok(/रिक्वेस्ट: PY-[2-9A-Z]{5}/.test(msg) && msg.includes("सेवा: कैब (शहर से बाहर)") && msg.includes("तारीख: बुधवार, 23 दिसंबर 2026") && msg.includes("लोग: 4") && msg.includes("नाम: राम कुमार") && msg.includes("ज़रूरत: प्रयागराज से वाराणसी, & वापसी #1 100% +2") && msg.includes("दूसरा नंबर: 9876543210") && !msg.includes("रात"), "message carries exactly what was entered; +91 number kept whole");
  const ref = await page.textContent("#doneRef");
  ok(await page.isVisible("#bookDone") && await page.isHidden("#bookForm") && msg.includes(ref) && await page.getAttribute("#bookDlg", "aria-labelledby") === "doneTitle", "confirmation replaces the form and is announced by its own title");
  ok(await page.getAttribute("#doneAgain", "href") === u, "Open WhatsApp again repeats the same message");
  await page.click("#doneCopy");
  await page.waitForTimeout(100);
  ok((await page.textContent("#doneCopy")) === "कॉपी हो गया" && (await page.evaluate(() => navigator.clipboard.readText())) === msg, "Copy the message puts the message on the clipboard");
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  ok(saved.length === 1 && saved[0].ref === ref && Object.keys(saved[0]).sort().join() === "at,date,kind,people,ref,span,svc", "phone keeps no name, number or typed text", JSON.stringify(saved));
  await page.click("#bookDone .done-actions [data-close]");
  await page.waitForTimeout(60);
  ok(!(await dlgOpen(page, "#bookDlg")) && (await page.getAttribute("#doneAgain", "href")) === null && await page.inputValue("#bName") === "", "closing wipes the message link and the name");

  // my requests
  ok(await page.isVisible("#openMy") && (await page.textContent("#myCount")) === "1", "My requests appears with 1");
  await page.click("#openMy");
  const item = await page.textContent("#myList li");
  ok(item.includes(ref) && item.includes("को बनाई") && !item.includes("भेजी"), "saved request is shown as created, not as sent", item);
  await page.click("#myList .my-follow");
  const follow = decode(await lastUrl(page));
  ok(follow.includes(ref) && follow.includes("2026"), "follow-up names the request and the full date", follow);
  page.once("dialog", (d) => d.accept());
  await page.click("#myClear");
  ok(await page.locator("#myList li").count() === 0 && await page.isVisible("#myEmpty") && await page.evaluate((k) => localStorage.getItem(k), KEY) === null, "Clear list removes it from the phone");
  await page.click("#myDlg .x");

  // cancelled form leaves nothing behind
  await page.locator('.svc [data-ask="stay"]').click();
  await page.click("#bExtra summary");
  await page.fill("#bName", "सीता"); await page.fill("#bAlt", "9876543210"); await page.fill("#bDetails", "मेरा लिखा");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(60);
  await page.locator('.svc [data-ask="cab"]').click();
  ok(await page.inputValue("#bName") === "" && await page.inputValue("#bAlt") === "" && await page.inputValue("#bDetails") === "" && !(await page.evaluate(() => document.querySelector("#bExtra").open)), "a cancelled form leaves no name, number or text for the next person");
  await closeBook(page);

  // pre-filled text does not leak into another request
  await page.locator("#placeList .place-cab").nth(3).click();
  ok((await page.inputValue("#bDetails")).includes("आनंद भवन") && await page.locator('input[name="svc"][value="cab"]').isChecked(), "place button pre-fills a cab request", await page.inputValue("#bDetails"));
  await page.locator('input[name="svc"][value="bus"]').check({ force: true });
  ok(await page.inputValue("#bDetails") === "", "changing the service drops the site's own pre-fill");
  await page.fill("#bDetails", "मैंने खुद लिखा");
  await page.locator('input[name="svc"][value="stay"]').check({ force: true });
  ok(await page.inputValue("#bDetails") === "मैंने खुद लिखा", "but keeps what the visitor typed");
  await closeBook(page);
  await page.locator("#placeList .place-cab").nth(3).click();
  await closeBook(page);
  await page.locator('.svc [data-ask="stay"]').click();
  ok(await page.inputValue("#bDetails") === "", "a closed cab pre-fill does not show up in a stay request");
  await send(page);
  const stay = decode(await lastUrl(page));
  ok(stay.includes("सेवा: रुकना (अभी तय नहीं)") && stay.includes("रात: 1") && !stay.includes("ज़रूरत") && !stay.includes("नाम:"), "a request with nothing typed still sends, with no empty lines", stay);
  await closeBook(page);

  // bathing day and road row
  await page.locator("#snanList button").nth(2).click();
  ok(await page.inputValue("#bDate") === "2027-02-06" && await page.locator('input[name="svc"][value="stay"]').isChecked() && await page.isVisible("#bookForm"), "Mauni Amavasya opens a stay request for 6 Feb 2027");
  await closeBook(page);
  await page.locator("#roadList .road-cab").first().click();
  ok(await page.locator('#kindChips input[value="out"]').isChecked() && (await page.inputValue("#bDetails")).includes("वाराणसी"), "road row pre-fills an out-of-city cab");
  await closeBook(page);

  // language
  await page.click('.lang-btn[data-lang="en"]');
  ok((await page.textContent("h1")) === "Coming to the Sangam?" && await page.evaluate(() => document.documentElement.lang) === "en" && (await page.title()).startsWith("Prayag Yatra"), "English switch updates headline, lang and title");
  ok((await page.textContent("#melaCount")) === "24 days to go" && (await page.textContent("#snanList li:nth-child(3)")).includes("Mauni Amavasya"), "lists follow the language");
  const left = await page.evaluate(() => [...document.querySelectorAll("main *, footer *, header *, dialog *")].filter((n) => n.children.length === 0 && /[ऀ-ॿ]/.test(n.textContent) && !n.closest("[lang=hi]")).map((n) => n.textContent.slice(0, 30)));
  ok(left.length === 0, "no Hindi left on the English page", JSON.stringify(left));
  await page.reload({ waitUntil: "networkidle" });
  ok(await page.evaluate(() => document.documentElement.lang) === "en", "language is remembered");

  // partner
  await page.click("#openPartner");
  await page.click('#partnerForm button[type="submit"]');
  ok(await page.isVisible("#errPName"), "partner: a name is required");
  await page.fill("#pName", "Sangam Guest House");
  await page.locator('input[name="ptype"][value="tent"]').check({ force: true });
  await page.click('#partnerForm button[type="submit"]');
  await page.waitForTimeout(80);
  const pm = decode(await lastUrl(page));
  ok(pm.includes("Business: Tents") && pm.includes("Name: Sangam Guest House") && pm.includes("Area: Prayagraj"), "partner message built", pm);
  ok(await page.isVisible("#bookDone") && await page.isHidden("#doneRef") && await page.inputValue("#pName") === "" && await page.locator('input[name="ptype"][value="hotel"]').isChecked(), "partner gets the same recovery panel, and the whole form is wiped");

  // preview honesty
  await closeBook(page);
  await page.click('.lang-btn[data-lang="hi"]');
  ok(await page.isVisible(".request [data-nodesk]") && (await page.textContent(".request [data-nodesk]")).startsWith("यह अभी प्रीव्यू है"), "the request card itself says this is a preview");
  const faq1 = await page.textContent("#faq details:nth-of-type(1) p"), faq5 = await page.textContent("#faq details:nth-of-type(5) p");
  ok(!faq1.includes("हमारी बुकिंग डेस्क") && !faq5.includes("हमारी बुकिंग डेस्क") && faq1.includes("प्रीव्यू"), "FAQ does not promise a booking desk that is not connected", faq1);
  ok(await page.getAttribute('meta[name="robots"]', "content") === "noindex", "preview is kept out of search engines");

  // leaving the page wipes an open form (the back button must not bring it back)
  await page.locator('.svc [data-ask="stay"]').click();
  await page.click("#bExtra summary");
  await page.fill("#bName", "गीता"); await page.fill("#bDetails", "निजी बात");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(60);
  ok(!(await dlgOpen(page, "#bookDlg")) && await page.inputValue("#bName") === "" && await page.inputValue("#bDetails") === "", "leaving the page closes and wipes an open form");

  // copy that fails says so and shows the text
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("no")); document.execCommand = () => false; });
  await page.locator('.svc [data-ask="bus"]').click();
  await send(page);
  await page.click("#doneCopy");
  await page.waitForTimeout(100);
  ok(await page.isVisible("#doneCopyFail") && (await page.inputValue("#doneText")).includes("सेवा: बस"), "if copying fails the message is shown to copy by hand");
  await closeBook(page);
  ok(await page.inputValue("#doneText") === "" && await page.isHidden("#doneText"), "and that text is wiped on close");

  ok(errs.length === 0, "no console errors or security-policy violations", errs.join(" | "));
  await ctx.close();
}

// ---- 2. Desk numbers set ----
{
  const { ctx, page, errs } = await open({ config: { whatsapp: "+91 98765-43210", phone: "+91 98765 43210", deskName: "Prayag Yatra, Civil Lines", hours: "7 am to 10 pm", defaultLang: "en", look: "mela" } });
  ok(await page.evaluate(() => document.documentElement.lang) === "en" && await page.evaluate(() => document.documentElement.dataset.look) === "mela", "config sets default language and look");
  ok(await page.isVisible(".request .also-call") && (await page.textContent(".request .also-call")).includes("+91 98765 43210"), "call option with the real number sits under the hero button");
  ok((await page.textContent("[data-contact]")).includes("Prayag Yatra, Civil Lines") && (await page.textContent("[data-contact]")).includes("7 am to 10 pm") && await page.isVisible("[data-contact-box]"), "footer says who runs the desk and when");
  await page.evaluate(() => window.scrollTo(0, 2500)); await page.waitForTimeout(400);
  ok(await page.getAttribute(".bar", "data-away") === "false" && await page.isVisible(".bar .call-link") && await page.isVisible(".bar .wa-link"), "phone bar shows Call and WhatsApp after scrolling");
  ok(await page.getAttribute(".bar .call-link", "href") === "tel:+919876543210" && (await page.getAttribute(".bar .wa-link", "href")).startsWith("https://wa.me/919876543210?text="), "numbers cleaned into tel: and wa.me links");
  await page.click(".bar .bar-main");
  ok(await page.isHidden("#bookForm [data-nodesk]") && await page.isVisible("#bookForm .also-call"), "no preview notice, call option in the sheet");
  await page.click("#bExtra summary");
  await page.fill("#bName", "Asha"); await page.fill("#bAlt", "९८७६५४३२१०");
  await send(page);
  const u = await lastUrl(page); const msg = decode(u);
  ok(u.startsWith("https://wa.me/919876543210?text=") && msg.includes("Callback number: 9876543210") && msg.includes("Nights: 1") && msg.includes("Service: Stay (No preference)"), "request goes to the desk number; Hindi digits understood", msg);
  await closeBook(page);
  ok((await page.textContent("#faq details:nth-of-type(1) p")).includes("booking desk") && await page.isHidden(".request [data-nodesk]"), "with a desk number the FAQ names the desk and the preview label is gone");
  for (const [typed, want] of [["+91 9 8 7 6 5 4 3 2 1 0", "9876543210"], ["\u202A+91 98765 43210\u202C", "9876543210"], ["98765432101", null], ["919876543210", "9876543210"]]) {
    await page.click(".request .request-go");
    await page.click("#bExtra summary");
    await page.fill("#bAlt", typed);
    await send(page);
    const shown = await page.isVisible("#bookDone");
    const m = shown ? decode(await lastUrl(page)) : "";
    ok(want ? m.includes("Callback number: " + want) : !shown && await page.isVisible("#errAlt"), "callback number " + JSON.stringify(typed) + (want ? " is understood" : " is refused, not cut to a wrong number"), m);
    await closeBook(page);
  }
  ok(errs.length === 0, "no console errors (configured)", errs.join(" | "));
  await ctx.close();
}

{
  const { ctx, page } = await open({ config: { whatsapp: "9876543210", phone: "", defaultLang: "hi", look: "sangam" } });
  await page.click("#request .request-go");
  const labelled = await page.isVisible("#bookForm [data-nodesk]");
  await send(page);
  ok(labelled && (await lastUrl(page)).startsWith("https://wa.me/?text=") && (await page.textContent("#faq details:nth-of-type(1) p")).includes("प्रीव्यू"), "a desk number without the country code is not used; the site stays a labelled preview");
  await ctx.close();
}

// ---- 3. Layout never overflows: widths x languages x looks, returning visitor, numbers set ----
{
  const bad = [];
  for (const width of [320, 360, 390, 412]) for (const look of ["sangam", "mela", "ota"]) for (const lang of ["hi", "en"]) {
    const { ctx, page } = await open({ width, height: 760, url: `?look=${look}&lang=${lang}`, seed: savedOne(), config: { whatsapp: "919876543210", phone: "+919876543210", defaultLang: "hi", look: "sangam" } });
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.evaluate(() => window.scrollTo(0, 2500)); await page.waitForTimeout(250);
    const barRight = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".bar .bar-btn")].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect().right)));
    await page.evaluate(() => window.scrollTo(0, 0));
    let dateMin = 999;
    for (const svc of ["stay", "cab", "bike", "bus"]) {
      await page.locator(`input[name="qsvc"][value="${svc}"]`).check({ force: true });
      const d = await page.locator("#qDate").boundingBox();
      dateMin = Math.min(dateMin, d.width);
      if (await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) > 0) dateMin = 0;
    }
    if (dateMin < 150) bad.push(`${width}/${look}/${lang}: hero date only ${Math.round(dateMin)}px wide`);
    await page.locator('input[name="qsvc"][value="stay"]').check({ force: true });
    await page.click("#openMy"); await page.click('#myDlg [data-ask]');
    const btn = await page.locator('#bookForm button[type="submit"]').boundingBox();
    const pill = await page.isVisible("#openMy");
    if (over > 0 || barRight > width + 0.5 || !btn || btn.y + btn.height > 760 || btn.x < 0 || btn.x + btn.width > width + 0.5 || !pill) bad.push(`${width}/${look}/${lang}: over=${over} barRight=${Math.round(barRight)} btnBottom=${btn && Math.round(btn.y + btn.height)}`);
    await ctx.close();
  }
  ok(bad.length === 0, "24 phone layouts x 4 services: no sideways scroll, date field usable, bar and Open WhatsApp button fully on screen", bad.join(" ; "));
}

// ---- 4. Desktop keyboard: typing a date ----
{
  const { ctx, page } = await open({ desktop: true, width: 1280, height: 800, url: "?lang=en" });
  await page.click("#request .request-go");
  await page.locator("#bDate").focus();
  await page.keyboard.type("28012027");
  ok(await page.inputValue("#bDate") === "2027-01-28", "typing 28/01/2027 leaves 28 January 2027 in the field", await page.inputValue("#bDate"));
  await send(page);
  const msg = decode(await lastUrl(page));
  ok(msg.includes("Date: Thursday, 28 January 2027"), "and that is the date sent", msg);
  await closeBook(page);
  await page.locator("#qDate").focus();
  await page.keyboard.type("15012027");
  await page.click("#request .request-go");
  ok(await page.inputValue("#bDate") === "2027-01-15", "a date typed in the hero card carries into the sheet", await page.inputValue("#bDate"));
  await closeBook(page);
  await page.fill("#qDate", "");
  await page.click("#request .request-go");
  await send(page);
  ok(await page.inputValue("#bDate") === "" && await page.isVisible("#errDate"), "a cleared date stays empty and is asked for, not silently replaced");
  // ?lang in the address must not undo a later choice
  await closeBook(page);
  await page.click('.lang-btn[data-lang="hi"]');
  await page.reload({ waitUntil: "networkidle" });
  ok(await page.evaluate(() => document.documentElement.lang) === "hi", "choosing Hindi sticks even when the address said English");
  await ctx.close();
}

// ---- 5. When things go wrong ----
{
  const { ctx, page } = await open({ popup: "blocked" });
  await page.click("#request .request-go");
  await send(page);
  await page.waitForURL(/^https:\/\/wa\.me\//, { timeout: 5000 }).catch(() => {});
  ok(page.url().startsWith("https://wa.me/?text="), "pop-up blocked: WhatsApp opens in the same tab instead", page.url().slice(0, 50));
  await ctx.close();
}
{
  const { ctx, page, errs } = await open({ seed: JSON.stringify([{ ref: "PY-ABCDE", svc: "cab", kind: "out", date: "2026-12-28", people: 4, span: 1 }, { ref: "PY-BCDEF", svc: "stay", kind: "any", date: "2026-12-01", people: 2, span: 1, at: 1 }, "junk", { ref: "<b>", svc: "cab", date: "2026-12-28", people: 1, span: 1, at: 5 }, { ref: "PY-CDEFG", svc: "cab", kind: "out", date: "2026-12-28", people: 4, span: 1, at: 1e18 }, { ref: "PY-DEFGH", svc: "cab", kind: "out", date: "2026-12-28", people: "4", span: 1.5, at: 5 }, { ref: "PY-EFGHJ", svc: "stay", kind: "any", date: "2026-12-21", people: 2, span: 1, at: 5 }]) });
  ok(await page.isHidden("#openMy") && errs.length === 0, "damaged, expired and malformed saved entries are dropped without breaking the page", errs.join(" | "));
  await page.click("#request .request-go");
  await send(page);
  ok((await lastUrl(page) || "").startsWith("https://wa.me/"), "and a request still goes through");
  await ctx.close();
}
{
  const { ctx, page, errs } = await open({ init: () => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); } });
  await page.click("#request .request-go");
  await send(page);
  ok((await lastUrl(page) || "").startsWith("https://wa.me/") && await page.isVisible("#bookDone") && errs.length === 0, "storage blocked: the request still goes through", errs.join(" | "));
  await ctx.close();
}
{
  const { ctx, page } = await open({ init: () => { delete HTMLDialogElement.prototype.showModal; delete HTMLDialogElement.prototype.close; } });
  await page.evaluate(() => window.scrollTo(0, 3000));
  await page.locator('.svc [data-ask="cab"]').click();
  const r = await page.locator("#bookDlg").boundingBox();
  ok(r && r.y >= 0 && r.y + r.height <= 801 && await page.isVisible('#bookForm button[type="submit"]'), "browser without showModal: the sheet is pinned on screen", JSON.stringify(r));
  const behind = await page.evaluate(() => { const b = document.querySelector(".place-cab").getBoundingClientRect(); const hit = document.elementFromPoint(Math.max(5, b.left + 5), Math.min(790, Math.max(5, b.top + 5))); return hit && (hit.className || hit.tagName); });
  ok(await page.locator(".sheet-back").count() === 1 && await page.evaluate(() => document.querySelector("#bookDlg").contains(document.activeElement)), "it covers the page behind it and takes the keyboard focus", String(behind));
  await page.keyboard.press("Escape");
  ok(await page.isHidden("#bookDlg") && await page.locator(".sheet-back").count() === 0 && await page.evaluate(() => document.activeElement.getAttribute("data-ask")) === "cab", "Escape closes it and focus returns to the button that opened it");
  await ctx.close();
}
{
  const { ctx, page } = await open({ noJs: true, url: "credits.html" });
  ok(await page.locator("#creditList .credit").count() === 15, "scripts off: all 15 photo credits are still on the page");
  await page.goto(base, { waitUntil: "networkidle" });
  ok(await page.isVisible(".ns") && (await page.textContent("h1")) === "संगम आ रहे हैं?", "scripts off: the page says so and still reads in Hindi");
  await ctx.close();
}

{
  const many = Array.from({ length: 25 }, (_, i) => ({ ref: "PY-2345" + "23456789ABCDEFGHJKLMNPQRS"[i], svc: "stay", kind: "any", date: i === 0 ? "2026-12-22" : "2026-12-30", people: 2, span: 1, at: Date.parse(NOW), extra: "x" }));
  const { ctx, page, errs } = await open({ seed: JSON.stringify(many) });
  await page.click("#openMy");
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  ok(await page.locator("#myList li").count() === 20 && kept.length === 20 && !("extra" in kept[0]) && kept[0].date === "2026-12-22" && errs.length === 0, "saved list: capped at 20, unknown fields dropped, a request for today is kept", errs.join(" | "));
  await ctx.close();
}
{
  const { ctx, page, errs } = await open({ init: () => { delete window.IntersectionObserver; } });
  await page.evaluate(() => window.scrollTo(0, 2500));
  ok(await page.isVisible(".bar .bar-main") && errs.length === 0, "browser without IntersectionObserver: the phone bar is simply always there", errs.join(" | "));
  await ctx.close();
}

// ---- 6. Pages and old data ----
{
  const { ctx, page, errs } = await open({ init: () => { if (!sessionStorage.old) { localStorage.setItem("py_demo_bookings", '[{"name":"x","phone":"9"}]'); sessionStorage.old = "1"; } } });
  ok(await page.evaluate(() => localStorage.getItem("py_demo_bookings")) === null, "names and phones kept by the first version of the page are removed");
  await page.goto(base + "credits.html", { waitUntil: "networkidle" });
  ok(await page.locator("#creditList .credit").count() === 15 && (await page.textContent("h1")) === "तस्वीरों का श्रेय", "credits page lists 15 photographs");
  const links = await page.evaluate(() => [...document.querySelectorAll("#creditList a")].map((a) => a.href));
  ok(links.every((h) => h.startsWith("https://commons.wikimedia.org/") || h.startsWith("https://creativecommons.org/")), "credit links go to Commons and the licences");
  await page.goto(base + "privacy.html", { waitUntil: "networkidle" });
  ok(await page.locator(".page-body p").count() === 6 && (await page.title()).includes("आपकी जानकारी"), "privacy page renders");
  ok(errs.length === 0, "no console errors (pages)", errs.join(" | "));
  await ctx.close();
}

// ---- 7. Dates: the day in India decides, wherever the phone thinks it is ----
for (const [now, zone, want, name] of [
  ["2027-01-14T23:30:00+05:30", "Asia/Kolkata", "कल से शुरू", "eve of the mela: starts tomorrow"],
  ["2027-01-15T00:00:30+05:30", "Asia/Kolkata", "मेला चल रहा है", "first minute of 15 January: the mela is on"],
  ["2027-01-15T01:30:00+05:30", "America/Los_Angeles", "मेला चल रहा है", "phone set to Los Angeles time: still the Indian date"],
  ["2027-01-13T22:00:00+05:30", "Pacific/Kiritimati", "2 दिन बाकी", "phone set to Kiritimati time: still the Indian date"]
]) {
  const { ctx, page } = await open({ now, zone });
  ok((await page.textContent("#melaCount")) === want, name, await page.textContent("#melaCount"));
  await ctx.close();
}
{
  const { ctx, page } = await open({ now: "2027-02-08T09:00:00+05:30" });
  const dis = await page.evaluate(() => [...document.querySelectorAll("#snanList button")].map((b) => b.disabled));
  ok(JSON.stringify(dis) === "[true,true,true,false,false,false]", "8 Feb 2027: the three past bathing days are switched off", JSON.stringify(dis));
  await ctx.close();
}
{
  const { ctx, page } = await open({ now: "2027-03-07T00:00:30+05:30" });
  ok(await page.isHidden("#mela"), "the day after the mela ends, its band is gone");
  await ctx.close();
}
{
  const { ctx, page } = await open({ now: "2026-12-22T23:50:00+05:30" });
  await page.clock.fastForward("00:20:00");
  await page.waitForTimeout(50);
  ok((await page.textContent("#melaCount")) === "23 दिन बाकी" && await page.getAttribute("#qDate", "min") === "2026-12-23" && await page.inputValue("#qDate") === "2026-12-24", "a page left open past midnight moves to the new day by itself; the untouched default follows", await page.textContent("#melaCount") + " " + await page.inputValue("#qDate"));
  await ctx.close();
}
{
  const { ctx, page } = await open({ now: "2026-12-22T23:58:00+05:30" });
  await page.click("#request .request-go");
  await page.clock.fastForward("00:03:00");
  await page.waitForTimeout(50);
  const shown = await page.inputValue("#bDate");
  await send(page);
  ok(shown === "2026-12-23" && decode(await lastUrl(page)).includes("23 दिसंबर 2026"), "a sheet left open across midnight keeps and sends the date it showed", shown);
  await ctx.close();
}
{
  const { ctx, page } = await open({ now: "2026-12-22T23:50:00+05:30" });
  await page.fill("#qDate", "2026-12-22");
  await page.clock.fastForward("00:20:00");
  await page.waitForTimeout(50);
  ok(await page.inputValue("#qDate") === "2026-12-22", "a date the visitor chose is not changed at midnight", await page.inputValue("#qDate"));
  await page.click("#request .request-go");
  await send(page);
  ok(await page.isVisible("#errDate") && (await page.evaluate(() => window.__opened.length)) === 0, "it is asked for again instead of being sent for the wrong day");
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
