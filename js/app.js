/* Prayag Yatra: language, the request flow and the small dynamic lists.
 * No server. A request becomes a WhatsApp message that the visitor sends. */
(function () {
  "use strict";

  var C = window.PY_CONFIG || {};
  var D = window.PY_CONTENT;
  var doc = document;
  var root = doc.documentElement;

  var WA = String(C.whatsapp || "").replace(/\D/g, "");
  if (!/^91[6-9]\d{9}$/.test(WA)) WA = "";   /* anything else is treated as "no desk yet": the site stays a preview */
  var PHONE = String(C.phone || "").replace(/[^\d+]/g, "");
  var KEY_REQ = "prayag-yatra:requests";
  var KEY_LANG = "prayag-yatra:lang";
  var MAX_SAVED = 20;
  var MAX_URL = 6000;
  var REF_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  var REF_RE = /^PY-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/;

  var lang = root.lang === "en" ? "en" : "hi";

  function $(sel, scope) { return (scope || doc).querySelector(sel); }
  function $$(sel, scope) { return Array.prototype.slice.call((scope || doc).querySelectorAll(sel)); }

  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- Words ---------- */

  function t(key, vars) {
    var s = D.t[lang][key];
    if (s == null) s = D.t.en[key];
    if (s == null) return key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); });
    return s;
  }

  /* Text a visitor typed, made safe to put in a message and a link. */
  function clean(value) {
    var s = String(value == null ? "" : value);
    try { encodeURIComponent(s); } catch (e) { s = s.replace(/[\uD800-\uDFFF]/g, ""); }
    return s.replace(/[\u0000-\u001F\u007F‎‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
  }

  /* "+91 98765 43210", "09876543210" or Devanagari digits all become 9876543210. */
  function mobileDigits(value) {
    return String(value || "")
      .replace(/[०-९]/g, function (c) { return String(c.charCodeAt(0) - 0x0966); })
      .replace(/[\s().\-\u0000-\u001F\u007F\u00A0\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
      .replace(/^(?:\+?91|0)(?=[6-9]\d{9}$)/, "");
  }

  function showNumber(digits) {
    var m = /^\+?91(\d{5})(\d{5})$/.exec(digits);
    return m ? "+91 " + m[1] + " " + m[2] : digits;
  }

  /* ---------- Dates: calendar days in India, whatever the phone's clock zone ---------- */

  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m || +m[1] < 2000) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function today() {
    try {
      var parts = {};
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
      var d = parse(parts.year + "-" + parts.month + "-" + parts.day);
      if (d) return d;
    } catch (e) { /* no time zone data: fall back to the phone's own date */ }
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  function fmt(d, opts) {
    return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN-u-nu-latn" : "en-IN", opts).format(d);
  }
  function longDate(d) { return fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }

  /* ---------- The request being written ---------- */

  var LIMITS = { people: [1, 60], span: [1, 30] };
  var state = { svc: "stay", kind: "any", date: iso(addDays(today(), 1)), counts: {} };
  D.services.forEach(function (s) { state.counts[s.id] = { people: s.people, span: 1 }; });

  var siteFilled = "";   /* details text the site put in, as opposed to typed by the visitor */
  var sugPick = -1;      /* which one-tap answer is chosen; kept apart from what the visitor types */
  var sugDrawn = "";
  var dateTouched = false;
  var kindsDrawn = "";
  var opener = null;     /* what had focus before a sheet opened, for browsers without showModal */
  var doneState = null;  /* what the confirmation panel is showing, so it can follow a language switch */
  var seenDay = iso(today());

  function service(id) {
    for (var i = 0; i < D.services.length; i++) if (D.services[i].id === id) return D.services[i];
    return D.services[0];
  }
  function count(key) { return state.counts[state.svc][key]; }
  function serviceLabel(svc, kind) {
    var name = t("svc." + svc);
    return kind && service(svc).kinds.indexOf(kind) !== -1 ? name + " (" + t("kind." + svc + "." + kind) + ")" : name;
  }

  function suggestions() {
    var svc = service(state.svc);
    var set = svc.sugByKind ? svc.sugByKind[state.kind] : svc.sug;
    return set ? set[lang] : [];
  }
  /* The site's own pre-fill and one-tap answer belong to one service and kind. */
  function dropSiteText() {
    var details = $("#bDetails");
    if (details && details.value === siteFilled) details.value = "";
    siteFilled = "";
    sugPick = -1;
  }
  function setService(id, kind) {
    var svc = service(id);
    var nextKind = svc.kinds.indexOf(kind) !== -1 ? kind : (svc.kinds[0] || "");
    if (svc.id !== state.svc || nextKind !== state.kind) dropSiteText();
    state.svc = svc.id;
    state.kind = nextKind;
  }
  function detailsText() {
    var picked = suggestions()[sugPick] || "";
    var typed = clean($("#bDetails").value);
    return picked && typed ? picked + ", " + typed : picked || typed;
  }

  /* ---------- WhatsApp ---------- */

  function waUrl(text) {
    try {
      var url = "https://wa.me/" + WA + "?text=" + encodeURIComponent(text);
      return url.length <= MAX_URL ? url : null;
    } catch (e) { return null; }
  }
  function openWa(url) {
    var w = null;
    try { w = window.open(url, "_blank"); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e2) { /* cross-origin, already safe */ } }
    else location.href = url;
  }

  function newRef() {
    var out = "";
    for (var i = 0; i < 5; i++) out += REF_CHARS.charAt(Math.floor(Math.random() * REF_CHARS.length));
    return "PY-" + out;
  }

  function requestMessage(r) {
    var lines = [
      t("msg.hello"),
      t("msg.ref") + ": " + r.ref,
      t("msg.service") + ": " + serviceLabel(r.svc, r.kind),
      t("msg.date") + ": " + longDate(parse(r.date)),
      t("msg.people." + r.svc) + ": " + r.people
    ];
    if (service(r.svc).span) lines.push(t("msg.span." + r.svc) + ": " + r.span);
    if (r.details) lines.push(t("msg.details") + ": " + r.details);
    if (r.name) lines.push(t("msg.name") + ": " + r.name);
    if (r.alt) lines.push(t("msg.alt") + ": " + r.alt);
    return lines.join("\n");
  }

  /* ---------- Saved requests (this phone only, never name, number or typed text) ---------- */

  function whole(n, limits) { return typeof n === "number" && Math.floor(n) === n && n >= limits[0] && n <= limits[1]; }
  /* Returns a clean copy with only the seven known fields, or null. */
  function validSaved(r) {
    if (!r || typeof r !== "object" || typeof r.ref !== "string" || !REF_RE.test(r.ref)) return null;
    if (typeof r.svc !== "string" || typeof r.date !== "string") return null;
    var d = parse(r.date), svc = service(r.svc);
    if (!d || svc.id !== r.svc) return null;
    var kind = typeof r.kind === "string" ? r.kind : "";
    if (kind ? svc.kinds.indexOf(kind) === -1 : svc.kinds.length > 0) return null;
    if (!whole(r.people, LIMITS.people) || !whole(r.span, LIMITS.span)) return null;
    if (typeof r.at !== "number" || !(r.at > 0) || isNaN(new Date(r.at).getTime())) return null;
    if (dayDiff(d, today()) > 0) return null;   /* gone once the travel date has passed */
    return { ref: r.ref, svc: r.svc, kind: kind, date: r.date, people: r.people, span: r.span, at: r.at };
  }
  function loadSaved() {
    try {
      var raw = localStorage.getItem(KEY_REQ);
      if (raw == null) return [];
      var list = JSON.parse(raw);
      var good = Array.isArray(list) ? list.map(validSaved).filter(Boolean).slice(0, MAX_SAVED) : [];
      if (!Array.isArray(list) || good.length !== list.length) writeSaved(good);
      return good;
    } catch (e) { return []; }
  }
  function writeSaved(list) {
    try {
      if (list.length) localStorage.setItem(KEY_REQ, JSON.stringify(list.slice(0, MAX_SAVED)));
      else localStorage.removeItem(KEY_REQ);
      return true;
    } catch (e) { return false; }
  }
  function saveRequest(r) {
    var list = loadSaved();
    list.unshift({ ref: r.ref, svc: r.svc, kind: r.kind, date: r.date, people: r.people, span: r.span, at: Date.now() });
    writeSaved(list);
  }
  function dropOldData() {
    /* Earlier versions of this page kept names and phone numbers in the browser. */
    try { ["py_demo_bookings", "py_demo_vendors", "py_requests", "py_lang"].forEach(function (k) { localStorage.removeItem(k); }); }
    catch (e) { /* storage off */ }
  }

  /* ---------- Dialogs ---------- */

  function openDlg(dlg) {
    if (!dlg) return;
    $$("dialog[open]").forEach(function (d) { if (d !== dlg) closeDlg(d); });
    if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); }
    else if (!dlg.hasAttribute("open")) {
      opener = doc.activeElement;
      dlg.classList.add("is-fallback");
      dlg.setAttribute("open", "");
      dlg.setAttribute("tabindex", "-1");
      var back = el("div", "sheet-back");
      back.addEventListener("click", function () { closeDlg(dlg); });
      doc.body.insertBefore(back, dlg);
      dlg.focus();
    }
    var body = $(".sheet-body", dlg);
    if (body) body.scrollTop = 0;
  }
  function focusable(dlg) {
    return $$("button, [href], input, textarea, summary", dlg).filter(function (n) { return !n.disabled && n.getClientRects().length > 0; });
  }
  /* Only reached without showModal: Escape closes, Tab stays inside the sheet. */
  function fallbackKeys(e) {
    var dlg = $("dialog.is-fallback[open]");
    if (!dlg) return;
    if (e.key === "Escape") { closeDlg(dlg); return; }
    if (e.key !== "Tab") return;
    var items = focusable(dlg);
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (!dlg.contains(doc.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function closeDlg(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === "function") { if (dlg.open) dlg.close(); }
    else if (dlg.hasAttribute("open")) {
      dlg.removeAttribute("open");
      $$(".sheet-back").forEach(function (n) { n.remove(); });
      afterClose(dlg);
      if (opener && opener.focus) opener.focus();
      opener = null;
    }
  }

  /* Whatever the visitor typed is wiped when a sheet closes, so the next person
   * to pick up the phone does not find it. */
  function afterClose(dlg) {
    if (dlg.id === "bookDlg") {
      ["#bName", "#bAlt", "#bDetails"].forEach(function (id) { $(id).value = ""; });
      siteFilled = "";
      sugPick = -1;
      doneState = null;
      $("#doneText").value = "";
      $("#doneText").hidden = true;
      $("#doneCopyFail").hidden = true;
      clearError($("#bDate"), $("#errDate"));
      clearError($("#bAlt"), $("#errAlt"));
      $("#doneAgain").removeAttribute("href");
      $("#bExtra").open = false;
      $("#bookForm").hidden = false;
      $("#bookDone").hidden = true;
      dlg.setAttribute("aria-labelledby", "bookTitle");
      paintDone();
      paintSuggestions();
    }
    if (dlg.id === "partnerDlg") {
      $("#partnerForm").reset();
      $("#pArea").value = t("pt.area.default");
      clearError($("#pName"), $("#errPName"));
    }
  }

  function showError(input, box, message) {
    box.textContent = message;
    box.hidden = false;
    input.setAttribute("aria-invalid", "true");
    markWrap(input, true);
  }
  function markWrap(input, bad) {
    var wrap = input.parentElement;
    if (wrap && wrap.classList.contains("date-wrap")) wrap.classList.toggle("is-bad", bad);
  }
  function clearError(input, box) {
    box.hidden = true;
    box.textContent = "";
    input.removeAttribute("aria-invalid");
    markWrap(input, false);
  }

  /* ---------- Painting the request controls ---------- */

  function paintService() {
    var svc = service(state.svc);
    $$('input[name="qsvc"], input[name="svc"]').forEach(function (r) { r.checked = r.value === state.svc; });

    var peopleLabel = t("bk.people." + state.svc);
    var spanLabel = svc.span ? t("bk.span." + state.svc) : "";
    $$("[data-people-label]").forEach(function (n) { n.textContent = peopleLabel; });
    $$("[data-span-label]").forEach(function (n) { n.textContent = spanLabel; });
    $$(".stepper").forEach(function (s) {
      var label = s.getAttribute("data-key") === "people" ? peopleLabel : spanLabel;
      s.setAttribute("aria-label", label);
      $('[data-step="-1"]', s).setAttribute("aria-label", label + " " + t("bk.less"));
      $('[data-step="1"]', s).setAttribute("aria-label", label + " " + t("bk.more"));
    });
    var spanSet = $("#spanSet");
    if (spanSet) spanSet.hidden = !svc.span;

    var details = $("#bDetails");
    if (details) {
      $("#bDetailsLbl").textContent = t("bk.ask." + state.svc);
      details.placeholder = t("bk.details." + state.svc);
    }
    paintKinds();
    paintSuggestions();
    paintCounts();
  }

  function paintCounts() {
    ["people", "span"].forEach(function (key) {
      $$('[data-val="' + key + '"]').forEach(function (n) { n.textContent = count(key); });
      $$('.stepper[data-key="' + key + '"]').forEach(function (s) {
        $('[data-step="-1"]', s).disabled = count(key) <= LIMITS[key][0];
        $('[data-step="1"]', s).disabled = count(key) >= LIMITS[key][1];
      });
    });
  }

  /* Never write into the field the visitor is typing in: Chrome restarts its
   * day/month/year entry on every write and the date comes out wrong. */
  function paintDate(source) {
    var min = iso(today());
    $$("#qDate, #bDate").forEach(function (inp) {
      if (inp.min !== min) inp.min = min;
      if (inp !== source && inp.value !== state.date) inp.value = state.date;
    });
    $$("[data-day]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(state.date === iso(addDays(today(), +b.getAttribute("data-day")))));
    });
    var read = $("#bDateRead"), d = parse(state.date);
    if (read) read.textContent = d ? t("bk.dateis", { date: longDate(d) }) : "";
    if (d && dayDiff(today(), d) >= 0 && $("#errDate")) clearError($("#bDate"), $("#errDate"));
  }

  function paintKinds() {
    var set = $("#kindSet"), box = $("#kindChips");
    if (!set || !box) return;
    var kinds = service(state.svc).kinds;
    set.hidden = kinds.length === 0;
    if (kindsDrawn !== state.svc + "|" + lang) {
      kindsDrawn = state.svc + "|" + lang;
      box.textContent = "";
      kinds.forEach(function (k) {
        var label = el("label", "chip");
        var input = el("input");
        input.type = "radio"; input.name = "kind"; input.value = k;
        input.addEventListener("change", function () {
          if (!input.checked || state.kind === k) return;
          dropSiteText();
          state.kind = k;
          paintSuggestions();
        });
        label.appendChild(input);
        label.appendChild(el("span", "", t("kind." + state.svc + "." + k)));
        box.appendChild(label);
      });
    }
    $$('input[name="kind"]', box).forEach(function (r) { r.checked = r.value === state.kind; });
  }

  /* One-tap answers to "where?", so the visitor need not type. Tapping one
   * never touches what the visitor has written in the box. */
  function paintSuggestions() {
    var box = $("#sugChips");
    if (!box) return;
    var list = suggestions();
    var key = state.svc + "|" + state.kind + "|" + lang;
    if (sugDrawn !== key) {
      sugDrawn = key;
      box.textContent = "";
      list.forEach(function (text, i) {
        var b = el("button", "chip-btn chip-sug", text);
        b.type = "button";
        b.addEventListener("click", function () { sugPick = sugPick === i ? -1 : i; paintSuggestions(); });
        box.appendChild(b);
      });
    }
    $$("button", box).forEach(function (b, i) { b.setAttribute("aria-pressed", String(i === sugPick)); });
  }

  /* ---------- The request sheet ---------- */

  function openBook(preset) {
    preset = preset || {};
    if (preset.svc) setService(preset.svc, preset.kind);
    if (preset.date && parse(preset.date)) { state.date = preset.date; dateTouched = true; }
    var dlg = $("#bookDlg");
    $("#bookForm").hidden = false;
    $("#bookDone").hidden = true;
    dlg.setAttribute("aria-labelledby", "bookTitle");
    doneState = null;
    if (preset.details != null || !dlg.open) {
      $("#bDetails").value = clean(preset.details);
      siteFilled = $("#bDetails").value;
      sugPick = -1;
    }
    clearError($("#bDate"), $("#errDate"));
    clearError($("#bAlt"), $("#errAlt"));
    paintService();
    paintDate();
    openDlg(dlg);
  }

  function showDone(info) {
    doneState = info;
    var dlg = $("#bookDlg");
    paintDone();
    $("#bookForm").hidden = true;
    $("#bookDone").hidden = false;
    dlg.setAttribute("aria-labelledby", "doneTitle");
    openDlg(dlg);
    $("#doneTitle").focus();
  }
  function paintDone() {
    var body = $("#doneBody");
    if (!body) return;
    $("#doneCopy").textContent = t("done.copy");
    if (!doneState) { body.textContent = ""; $("#doneRef").textContent = ""; return; }
    body.textContent = t(doneState.ref ? "done.body" : "done.body.plain");
    $("#doneRef").textContent = doneState.ref || "";
    $("#doneRef").hidden = !doneState.ref;
    var again = $("#doneAgain");
    again.hidden = !doneState.url;
    if (doneState.url) again.href = doneState.url; else again.removeAttribute("href");
    $("#doneNoLink").hidden = !!doneState.url;
  }

  function copyMessage() {
    if (!doneState) return;
    var btn = $("#doneCopy"), text = doneState.text;
    function copied() { btn.textContent = t("done.copied"); }
    function oldWay() {
      var ta = el("textarea", "clip");
      ta.value = text;
      ta.setAttribute("readonly", "");
      $("#bookDlg").appendChild(ta);
      ta.select();
      var done = false;
      try { done = doc.execCommand("copy"); } catch (e) { done = false; }
      ta.remove();
      if (done) copied(); else byHand();
      btn.focus();
    }
    function byHand() {
      $("#doneCopyFail").hidden = false;
      $("#doneText").value = text;
      $("#doneText").hidden = false;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, oldWay);
    else oldWay();
  }

  function submitBook(e) {
    e.preventDefault();
    var date = $("#bDate"), alt = $("#bAlt");
    var errDate = $("#errDate"), errAlt = $("#errAlt");
    var firstBad = null;

    var d = parse(date.value);
    if (!d || dayDiff(today(), d) < 0) { showError(date, errDate, t("err.date")); firstBad = firstBad || date; }
    else { clearError(date, errDate); state.date = date.value; }

    var altVal = mobileDigits(alt.value);
    if (alt.value.trim() !== "" && !/^[6-9]\d{9}$/.test(altVal)) {
      showError(alt, errAlt, t("err.alt"));
      $("#bExtra").open = true;
      firstBad = firstBad || alt;
    } else clearError(alt, errAlt);

    if (firstBad) { firstBad.focus(); return; }

    var req = {
      ref: newRef(), svc: state.svc, kind: state.kind, date: state.date,
      people: count("people"), span: count("span"),
      details: detailsText(), name: clean($("#bName").value), alt: altVal
    };
    var text = requestMessage(req);
    var url = waUrl(text);
    saveRequest(req);
    try { renderMy(); } catch (err) { /* the list is a convenience; never block the handoff */ }

    ["#bName", "#bAlt", "#bDetails"].forEach(function (id) { $(id).value = ""; });
    siteFilled = "";
    sugPick = -1;
    showDone({ ref: req.ref, text: text, url: url });
    if (url) openWa(url);
  }

  /* ---------- My requests ---------- */

  function renderMy() {
    var list = loadSaved();
    var open = $("#openMy"), count_ = $("#myCount"), ul = $("#myList"), empty = $("#myEmpty"), clear = $("#myClear");
    if (open) { open.hidden = list.length === 0; count_.textContent = list.length; }
    if (!ul) return;
    ul.textContent = "";
    empty.hidden = list.length !== 0;
    clear.hidden = list.length === 0;
    list.forEach(function (r) {
      var d = parse(r.date);
      var li = el("li", "my-item");
      li.appendChild(el("strong", "", serviceLabel(r.svc, r.kind)));
      li.appendChild(el("span", "my-meta", longDate(d)));
      var meta = el("span", "my-meta");
      meta.appendChild(el("span", "my-ref", r.ref));
      meta.appendChild(doc.createTextNode(", " + t("my.sent", { date: fmt(new Date(r.at), { day: "numeric", month: "long" }) })));
      li.appendChild(meta);
      var btn = el("button", "my-follow", t("my.follow"));
      btn.type = "button";
      btn.addEventListener("click", function () {
        var url = waUrl(t("msg.follow", { ref: r.ref, service: serviceLabel(r.svc, r.kind), date: fmt(d, { day: "numeric", month: "long", year: "numeric" }) }));
        if (url) openWa(url);
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
  }

  /* ---------- Partner ---------- */

  function submitPartner(e) {
    e.preventDefault();
    var name = $("#pName"), err = $("#errPName");
    var nameVal = clean(name.value);
    if (nameVal.length < 2) { showError(name, err, t("err.pname")); name.focus(); return; }
    clearError(name, err);
    var type = ($('input[name="ptype"]:checked') || {}).value || "hotel";
    var area = clean($("#pArea").value);
    var details = clean($("#pDetails").value);
    var lines = [t("msg.partner"), t("msg.p.type") + ": " + t("pt." + type), t("msg.p.name") + ": " + nameVal];
    if (area) lines.push(t("msg.p.area") + ": " + area);
    if (details) lines.push(t("msg.p.details") + ": " + details);
    var text = lines.join("\n");
    var url = waUrl(text);
    closeDlg($("#partnerDlg"));
    showDone({ ref: "", text: text, url: url });
    if (url) openWa(url);
  }

  /* ---------- Lists drawn from content ---------- */

  function renderSnan() {
    var sec = $("#mela"), ol = $("#snanList"), countdown = $("#melaCount");
    if (!sec || !ol) return;
    var now = today(), start = parse(D.mela.start), end = parse(D.mela.end);
    if (dayDiff(end, now) > 0) { sec.hidden = true; return; }

    var toGo = dayDiff(now, start);
    countdown.hidden = false;
    countdown.textContent = toGo > 1 ? t("mela.daysToGo", { n: toGo }) : toGo === 1 ? t("mela.tomorrow") : t("mela.on");

    ol.textContent = "";
    D.mela.snan.forEach(function (s) {
      var d = parse(s.date), past = dayDiff(now, d) < 0;
      var li = el("li");
      var b = el("button", "snan-day");
      b.type = "button";
      b.disabled = past;
      b.appendChild(el("span", "snan-num", fmt(d, { day: "numeric" })));
      b.appendChild(el("span", "snan-when", fmt(d, { month: "long" }) + ", " + fmt(d, { weekday: "long" })));
      b.appendChild(el("span", "snan-name", s[lang]));
      if (past) b.appendChild(el("span", "snan-flag", t("mela.past")));
      else if (s.biggest) b.appendChild(el("span", "snan-flag", t("mela.biggest")));
      if (!past) {
        b.setAttribute("aria-label", t("mela.ask", { name: s[lang], date: fmt(d, { day: "numeric", month: "long" }) }));
        b.addEventListener("click", function () { openBook({ svc: "stay", date: s.date }); });
      }
      li.appendChild(b);
      ol.appendChild(li);
    });
  }

  function renderPlaces() {
    var box = $("#placeList");
    if (!box) return;
    box.textContent = "";
    D.places.forEach(function (p) {
      var a = el("article", "place");
      var img = el("img", "place-img");
      img.loading = "lazy";
      img.sizes = "(max-width: 700px) 46vw, (max-width: 1000px) 31vw, 270px";
      img.srcset = p.img.replace(".webp", "-400.webp") + " 400w, " + p.img + " 800w";
      img.src = p.img; img.width = 800; img.height = 600; img.alt = "";
      a.appendChild(img);
      a.appendChild(el("h3", "h3", p[lang].n));
      a.appendChild(el("p", "", p[lang].d));
      var b = el("button", "place-cab", t("places.cab"));
      b.type = "button";
      b.setAttribute("aria-label", t("places.cab") + ": " + p[lang].n);
      b.addEventListener("click", function () { openBook({ svc: "cab", kind: "city", details: t("pre.to", { name: p[lang].n }) }); });
      a.appendChild(b);
      box.appendChild(a);
    });
  }

  function renderRoads() {
    var ul = $("#roadList");
    if (!ul) return;
    ul.textContent = "";
    var max = Math.max.apply(null, D.roads.map(function (r) { return r.km; }));
    D.roads.forEach(function (r) {
      var li = el("li", "road");
      var name = el("span", "road-name", r[lang]);
      name.appendChild(el("span", "road-km", t("reach.km", { n: r.km })));
      li.appendChild(name);
      var bar = el("span", "road-bar"), fill = el("i");
      fill.style.width = Math.round((r.km / max) * 100) + "%";
      bar.appendChild(fill);
      li.appendChild(bar);
      var b = el("button", "road-cab", t("reach.cab"));
      b.type = "button";
      b.setAttribute("aria-label", t("reach.cab") + ": " + r[lang]);
      b.addEventListener("click", function () { openBook({ svc: "cab", kind: "out", details: t("pre.from", { name: r[lang] }) }); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  function renderCredits() {
    var box = $("#creditList");
    if (!box || !window.PY_CREDITS) return;
    box.textContent = "";
    window.PY_CREDITS.forEach(function (c) {
      var use = D.t.en["cr.use." + c.use] ? t("cr.use." + c.use) : null;
      if (!use) {
        var place = D.places.filter(function (p) { return p.id === c.use; })[0];
        use = place ? place[lang].n : t("svcs." + c.use + ".t");
      }
      var item = el("div", "credit");
      item.appendChild(el("strong", "", use));
      var title = el("span");
      var link = el("a", "", c.title);
      link.href = c.page; link.rel = "noopener";
      title.appendChild(link);
      item.appendChild(title);
      var by = el("span", "", t("cr.by") + ": " + c.author + ". " + t("cr.lic") + ": ");
      var lic = el("a", "", c.license);
      lic.href = c.licenseUrl; lic.rel = "noopener license";
      by.appendChild(lic);
      item.appendChild(by);
      box.appendChild(item);
    });
  }

  /* Who is on the other end: shown only once the owner has filled js/config.js. */
  function renderContact() {
    var rows = [];
    if (C.deskName) rows.push({ text: String(C.deskName) });
    if (C.hours) rows.push({ text: String(C.hours) });
    if (WA) rows.push({ label: t("foot.wa"), text: showNumber(WA), href: waUrl(t("msg.general")) });
    if (PHONE) rows.push({ label: t("foot.call"), text: showNumber(PHONE), href: "tel:" + PHONE });
    $$("[data-contact]").forEach(function (ul) {
      ul.textContent = "";
      rows.forEach(function (r) {
        var li = el("li");
        if (r.label) li.appendChild(doc.createTextNode(r.label + ": "));
        if (r.href) { var a = el("a", "", r.text); a.href = r.href; a.rel = "noopener"; li.appendChild(a); }
        else li.appendChild(doc.createTextNode(r.text));
        ul.appendChild(li);
      });
    });
    $$("[data-contact-box]").forEach(function (box) { box.hidden = rows.length === 0; });
    $$("[data-needs-contact]").forEach(function (n) { n.hidden = !WA && !PHONE; });
    $$("[data-call-number]").forEach(function (n) { n.textContent = PHONE ? showNumber(PHONE) : ""; });
  }

  /* ---------- Language ---------- */

  function previewParams() {
    var have = new URLSearchParams(location.search), keep = new URLSearchParams();
    if (have.has("pick")) keep.set("pick", "1");
    if (have.has("look")) keep.set("look", root.getAttribute("data-look"));
    if (have.has("lang")) keep.set("lang", lang);
    var s = keep.toString();
    return s ? "?" + s : "";
  }

  function applyLang() {
    root.lang = lang;
    $$("[data-t]").forEach(function (n) { n.textContent = t((!WA && n.getAttribute("data-tpv")) || n.getAttribute("data-t")); });
    $$("[data-ta]").forEach(function (n) { n.setAttribute("aria-label", t(n.getAttribute("data-ta"))); });
    $$("[data-talt]").forEach(function (n) { n.setAttribute("alt", t(n.getAttribute("data-talt"))); });
    $$(".lang-btn").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === lang)); });
    var titleKey = doc.body.getAttribute("data-title");
    doc.title = titleKey ? t(titleKey) + " | " + t("brand") : t("meta.title");

    var area = $("#pArea");
    if (area && (area.value === "" || area.value === D.t.hi["pt.area.default"] || area.value === D.t.en["pt.area.default"])) area.value = t("pt.area.default");
    var pDetails = $("#pDetails");
    if (pDetails) pDetails.placeholder = t("pt.details.ph");

    var extra = previewParams();
    $$("a[data-keep]").forEach(function (a) { a.href = a.getAttribute("href").split("?")[0] + extra; });

    paintService();
    paintDate();
    paintDone();
    renderSnan();
    renderPlaces();
    renderRoads();
    try { renderMy(); } catch (e) { /* damaged list: leave the pill hidden */ }
    renderCredits();
    renderContact();
    $$(".wa-link").forEach(function (a) { a.href = waUrl(t("msg.general")) || "https://wa.me/" + WA; });
    pickBar();
  }

  function setLang(next) {
    if (next !== "hi" && next !== "en") return;
    lang = next;
    try { localStorage.setItem(KEY_LANG, lang); } catch (e) { /* storage off */ }
    var params = new URLSearchParams(location.search);
    if (params.has("lang") && window.history && history.replaceState) {
      params.set("lang", lang);
      history.replaceState(null, "", location.pathname + "?" + params.toString() + location.hash);
    }
    applyLang();
  }

  /* A page left open overnight moves on to the new day. A date the visitor
   * chose is left alone, even if it is now in the past: sending asks for it again. */
  function wake() {
    var now = iso(today());
    if (now === seenDay) return;
    seenDay = now;
    var book = $("#bookDlg");
    if (!dateTouched && !(book && book.hasAttribute("open"))) state.date = iso(addDays(today(), 1));
    paintDate();
    renderSnan();
    try { renderMy(); } catch (e) { /* see applyLang */ }
    var year = $("#year");
    if (year) year.textContent = today().getFullYear();
  }
  function wakeAtMidnight() {
    var IST = 19800000, DAY = 86400000;
    var wait = DAY - ((Date.now() + IST) % DAY) + 1000;
    setTimeout(function () { wake(); wakeAtMidnight(); }, wait);
  }

  /* Leaving the page (a link, the back button, WhatsApp in this tab): close
   * every sheet and wipe it, so the browser cannot bring a filled form back. */
  function wipeSheets() {
    $$("dialog").forEach(function (dlg) {
      var wasOpen = dlg.hasAttribute("open");
      closeDlg(dlg);
      if (wasOpen || dlg.id === "bookDlg" || dlg.id === "partnerDlg") afterClose(dlg);
    });
  }

  /* ---------- Wiring ---------- */

  function wire() {
    $$(".lang-btn").forEach(function (b) { b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); }); });

    $$('input[name="qsvc"], input[name="svc"]').forEach(function (r) {
      r.addEventListener("change", function () {
        if (!r.checked) return;
        setService(r.value);
        paintService();
      });
    });

    $$(".stepper").forEach(function (s) {
      var key = s.getAttribute("data-key");
      $$("[data-step]", s).forEach(function (b) {
        b.addEventListener("click", function () {
          var next = count(key) + (+b.getAttribute("data-step"));
          state.counts[state.svc][key] = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], next));
          paintCounts();
        });
      });
    });

    $$("#qDate, #bDate").forEach(function (inp) {
      inp.addEventListener("change", function () {
        dateTouched = true;
        state.date = parse(inp.value) ? inp.value : "";
        paintDate(inp);
      });
    });
    $$("[data-day]").forEach(function (b) {
      b.addEventListener("click", function () { dateTouched = true; state.date = iso(addDays(today(), +b.getAttribute("data-day"))); paintDate(); });
    });

    var quick = $("#request");
    if (quick) quick.addEventListener("submit", function (e) { e.preventDefault(); openBook({}); });

    $$("[data-ask]").forEach(function (b) {
      b.addEventListener("click", function () {
        var svc = b.getAttribute("data-ask");
        openBook(svc ? { svc: svc } : {});
      });
    });

    var bookForm = $("#bookForm");
    if (bookForm) bookForm.addEventListener("submit", submitBook);
    var partnerForm = $("#partnerForm");
    if (partnerForm) partnerForm.addEventListener("submit", submitPartner);
    var copy = $("#doneCopy");
    if (copy) copy.addEventListener("click", copyMessage);

    $$("#openPartner, #footPartner").forEach(function (b) { b.addEventListener("click", function () { openDlg($("#partnerDlg")); }); });
    var openMy = $("#openMy");
    if (openMy) openMy.addEventListener("click", function () { renderMy(); openDlg($("#myDlg")); });
    var myClear = $("#myClear");
    if (myClear) myClear.addEventListener("click", function () {
      if (window.confirm(t("my.clearConfirm"))) { writeSaved([]); renderMy(); }
    });

    $$("dialog").forEach(function (dlg) {
      $$("[data-close]", dlg).forEach(function (b) { b.addEventListener("click", function () { closeDlg(dlg); }); });
      dlg.addEventListener("close", function () { afterClose(dlg); });
    });

    $$(".call-link").forEach(function (a) { if (PHONE) { a.href = "tel:" + PHONE; a.hidden = false; } });
    $$(".wa-link").forEach(function (a) { a.hidden = !WA; });
    $$("[data-nodesk]").forEach(function (n) { n.hidden = !!WA; });

    /* Phone action bar: stay out of the way while the request card itself is on screen. */
    var bar = $(".bar");
    if (bar && quick && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        bar.setAttribute("data-away", String(entries[0].intersectionRatio >= 0.35));
      }, { threshold: [0, 0.35, 1] }).observe(quick);
    }

    doc.addEventListener("visibilitychange", function () { if (!doc.hidden) wake(); });
    doc.addEventListener("keydown", fallbackKeys);
    window.addEventListener("pageshow", function (e) { if (e.persisted) wipeSheets(); wake(); });
    window.addEventListener("pagehide", wipeSheets);
    wakeAtMidnight();

    var year = $("#year");
    if (year) year.textContent = today().getFullYear();
  }

  /* Only with ?pick in the address: lets the owner compare the three looks. */
  function pickBar() {
    $$(".pickbar").forEach(function (n) { n.remove(); });
    if (!new URLSearchParams(location.search).has("pick")) return;
    var looks = [["sangam", "Sangam"], ["mela", "Mela"], ["ota", "Booking blue"]];
    var bar = el("nav", "pickbar");
    bar.setAttribute("aria-label", "Visual direction");
    looks.forEach(function (l) {
      var a = el("a", "", l[1]);
      a.href = "?pick=1&look=" + l[0] + "&lang=" + lang;
      if (root.getAttribute("data-look") === l[0]) a.setAttribute("aria-current", "true");
      bar.appendChild(a);
    });
    doc.body.appendChild(bar);
  }

  dropOldData();
  wire();
  applyLang();
})();
