/* Prayag Yatra: language, the request flow and the small dynamic lists.
 * No server. A request becomes a WhatsApp message that the visitor sends. */
(function () {
  "use strict";

  var C = window.PY_CONFIG || {};
  var D = window.PY_CONTENT;
  var doc = document;
  var root = doc.documentElement;

  var WA = String(C.whatsapp || "").replace(/\D/g, "");
  var PHONE = String(C.phone || "").replace(/[^\d+]/g, "");
  var STORE = "py_requests";
  var MAX_SAVED = 20;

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

  /* ---------- Dates (always local, never UTC) ---------- */

  function pad(n) { return n < 10 ? "0" + n : String(n); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  }
  function fmt(d, opts) {
    return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN-u-nu-latn" : "en-IN", opts).format(d);
  }
  function longDate(d) { return fmt(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }

  /* ---------- State of the request being written ---------- */

  var LIMITS = { people: [1, 60], span: [1, 30] };
  var state = { svc: "stay", kind: "any", date: iso(addDays(today(), 1)), people: 2, span: 1 };

  function service(id) {
    for (var i = 0; i < D.services.length; i++) if (D.services[i].id === id) return D.services[i];
    return D.services[0];
  }
  function serviceLabel(svc, kind) {
    var name = t("svc." + svc);
    return kind && service(svc).kinds.indexOf(kind) !== -1 ? name + " (" + t("kind." + svc + "." + kind) + ")" : name;
  }

  /* ---------- WhatsApp ---------- */

  function waUrl(text) { return "https://wa.me/" + WA + "?text=" + encodeURIComponent(text); }
  function openWa(url) {
    var w = window.open(url, "_blank");
    if (w) { try { w.opener = null; } catch (e) { /* cross-origin, already safe */ } }
    else location.href = url;
  }

  function newRef() {
    var chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    var out = "";
    for (var i = 0; i < 5; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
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
    lines.push(t("msg.name") + ": " + r.name);
    if (r.alt) lines.push(t("msg.alt") + ": " + r.alt);
    return lines.join("\n");
  }

  /* ---------- Saved requests (this phone only, no name or number) ---------- */

  function loadSaved() {
    try {
      var list = JSON.parse(localStorage.getItem(STORE) || "[]");
      return Array.isArray(list) ? list.filter(function (r) { return r && r.ref && parse(r.date); }) : [];
    } catch (e) { return []; }
  }
  function writeSaved(list) {
    try { localStorage.setItem(STORE, JSON.stringify(list.slice(0, MAX_SAVED))); } catch (e) { /* storage off */ }
  }
  function saveRequest(r) {
    var list = loadSaved();
    list.unshift({ ref: r.ref, svc: r.svc, kind: r.kind, date: r.date, people: r.people, span: r.span, at: Date.now() });
    writeSaved(list);
  }
  function dropOldDemoData() {
    /* The first version of this page kept names and phone numbers in the browser. */
    try { localStorage.removeItem("py_demo_bookings"); localStorage.removeItem("py_demo_vendors"); } catch (e) { /* storage off */ }
  }

  /* ---------- Dialog helpers ---------- */

  function openDlg(dlg) {
    if (!dlg) return;
    $$("dialog[open]").forEach(function (d) { if (d !== dlg) closeDlg(d); });
    if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute("open", "");
  }
  function closeDlg(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === "function") { if (dlg.open) dlg.close(); }
    else dlg.removeAttribute("open");
  }

  function showError(input, box, message) {
    box.textContent = message;
    box.hidden = false;
    input.setAttribute("aria-invalid", "true");
  }
  function clearError(input, box) {
    box.hidden = true;
    box.textContent = "";
    input.removeAttribute("aria-invalid");
  }

  /* ---------- Painting the request controls from state ---------- */

  function syncControls() {
    var svc = service(state.svc);

    $$('input[name="qsvc"], input[name="svc"]').forEach(function (r) { r.checked = r.value === state.svc; });

    $$("[data-people-label]").forEach(function (n) { n.textContent = t("bk.people." + state.svc); });
    $$("[data-span-label]").forEach(function (n) { n.textContent = svc.span ? t("bk.span." + state.svc) : ""; });
    var spanSet = $("#spanSet");
    if (spanSet) spanSet.hidden = !svc.span;

    ["people", "span"].forEach(function (key) {
      $$('[data-val="' + key + '"]').forEach(function (n) { n.textContent = state[key]; });
      $$('.stepper[data-key="' + key + '"]').forEach(function (s) {
        $('[data-step="-1"]', s).disabled = state[key] <= LIMITS[key][0];
        $('[data-step="1"]', s).disabled = state[key] >= LIMITS[key][1];
      });
    });

    var min = iso(today());
    $$("#qDate, #bDate").forEach(function (inp) { inp.min = min; inp.value = state.date; });
    $$("[data-day]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(state.date === iso(addDays(today(), +b.getAttribute("data-day")))));
    });

    var details = $("#bDetails");
    if (details) details.placeholder = t("bk.details." + state.svc);

    renderKinds();
  }

  function renderKinds() {
    var set = $("#kindSet"), box = $("#kindChips");
    if (!set || !box) return;
    var kinds = service(state.svc).kinds;
    set.hidden = kinds.length === 0;
    box.textContent = "";
    if (kinds.indexOf(state.kind) === -1) state.kind = kinds[0] || "";
    kinds.forEach(function (k) {
      var label = el("label", "chip");
      var input = el("input");
      input.type = "radio"; input.name = "kind"; input.value = k; input.checked = k === state.kind;
      input.addEventListener("change", function () { state.kind = k; });
      label.appendChild(input);
      label.appendChild(el("span", "", t("kind." + state.svc + "." + k)));
      box.appendChild(label);
    });
  }

  /* ---------- Opening the request sheet ---------- */

  function openBook(preset) {
    preset = preset || {};
    if (preset.svc) { state.svc = service(preset.svc).id; state.kind = preset.kind || service(state.svc).kinds[0] || ""; }
    if (preset.date && parse(preset.date)) state.date = preset.date;
    var form = $("#bookForm"), done = $("#bookDone");
    form.hidden = false; done.hidden = true;
    if (preset.details != null) $("#bDetails").value = preset.details;
    ["Date", "Name", "Alt"].forEach(function (k) { clearError($("#b" + k), $("#err" + k)); });
    syncControls();
    openDlg($("#bookDlg"));
  }

  function submitBook(e) {
    e.preventDefault();
    var name = $("#bName"), date = $("#bDate"), alt = $("#bAlt");
    var errName = $("#errName"), errDate = $("#errDate"), errAlt = $("#errAlt");
    var firstBad = null;

    var d = parse(date.value);
    if (!d || dayDiff(today(), d) < 0) { showError(date, errDate, t("err.date")); firstBad = firstBad || date; }
    else { clearError(date, errDate); state.date = date.value; }

    var nameVal = name.value.replace(/\s+/g, " ").trim();
    if (nameVal.length < 2) { showError(name, errName, t("err.name")); firstBad = firstBad || name; }
    else clearError(name, errName);

    var altVal = alt.value.replace(/\D/g, "");
    if (alt.value.trim() !== "" && !/^[6-9]\d{9}$/.test(altVal)) { showError(alt, errAlt, t("err.alt")); firstBad = firstBad || alt; }
    else clearError(alt, errAlt);

    if (firstBad) { firstBad.focus(); return; }

    var req = {
      ref: newRef(), svc: state.svc, kind: state.kind, date: state.date,
      people: state.people, span: state.span,
      details: $("#bDetails").value.replace(/\s+/g, " ").trim(),
      name: nameVal, alt: altVal
    };
    var url = waUrl(requestMessage(req));
    saveRequest(req);
    renderMy();

    $("#doneRef").textContent = req.ref;
    $("#doneAgain").href = url;
    $("#bookForm").hidden = true;
    $("#bookDone").hidden = false;
    $("#doneTitle").focus();

    name.value = ""; alt.value = ""; $("#bDetails").value = "";
    openWa(url);
  }

  /* ---------- My requests ---------- */

  function renderMy() {
    var list = loadSaved();
    var open = $("#openMy"), count = $("#myCount"), ul = $("#myList"), empty = $("#myEmpty"), clear = $("#myClear");
    if (open) { open.hidden = list.length === 0; count.textContent = list.length; }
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
        openWa(waUrl(t("msg.follow", { ref: r.ref, service: serviceLabel(r.svc, r.kind), date: fmt(d, { day: "numeric", month: "long" }) })));
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
  }

  /* ---------- Partner ---------- */

  function submitPartner(e) {
    e.preventDefault();
    var name = $("#pName"), err = $("#errPName");
    var nameVal = name.value.replace(/\s+/g, " ").trim();
    if (nameVal.length < 2) { showError(name, err, t("err.pname")); name.focus(); return; }
    clearError(name, err);
    var type = ($('input[name="ptype"]:checked') || {}).value || "hotel";
    var area = $("#pArea").value.replace(/\s+/g, " ").trim();
    var details = $("#pDetails").value.replace(/\s+/g, " ").trim();
    var lines = [t("msg.partner"), t("msg.p.type") + ": " + t("pt." + type), t("msg.p.name") + ": " + nameVal];
    if (area) lines.push(t("msg.p.area") + ": " + area);
    if (details) lines.push(t("msg.p.details") + ": " + details);
    closeDlg($("#partnerDlg"));
    name.value = ""; $("#pDetails").value = "";
    openWa(waUrl(lines.join("\n")));
  }

  /* ---------- Lists drawn from content ---------- */

  function renderSnan() {
    var sec = $("#mela"), ol = $("#snanList"), count = $("#melaCount");
    if (!sec || !ol) return;
    var now = today(), start = parse(D.mela.start), end = parse(D.mela.end);
    if (dayDiff(end, now) > 0) { sec.hidden = true; return; }

    var toGo = dayDiff(now, start);
    count.hidden = false;
    count.textContent = toGo > 1 ? t("mela.daysToGo", { n: toGo }) : toGo === 1 ? t("mela.tomorrow") : t("mela.on");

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
      img.src = p.img; img.width = 800; img.height = 600; img.alt = ""; img.loading = "lazy";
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
      var use = c.use === "hero" || c.use === "mela" ? t("cr.use." + c.use) : null;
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

  /* ---------- Language ---------- */

  function applyLang() {
    root.lang = lang;
    $$("[data-t]").forEach(function (n) { n.textContent = t(n.getAttribute("data-t")); });
    $$("[data-ta]").forEach(function (n) { n.setAttribute("aria-label", t(n.getAttribute("data-ta"))); });
    $$("[data-tp]").forEach(function (n) { n.setAttribute("placeholder", t(n.getAttribute("data-tp"))); });
    $$("[data-talt]").forEach(function (n) { n.setAttribute("alt", t(n.getAttribute("data-talt"))); });
    $$(".lang-btn").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === lang)); });
    var titleKey = doc.body.getAttribute("data-title");
    doc.title = titleKey ? t(titleKey) + " | " + t("brand") : t("meta.title");

    var area = $("#pArea");
    if (area && (area.value === "" || area.value === D.t.hi["pt.area.default"] || area.value === D.t.en["pt.area.default"])) area.value = t("pt.area.default");
    var pDetails = $("#pDetails");
    if (pDetails) pDetails.placeholder = t("pt.details.ph");

    syncControls();
    renderSnan();
    renderPlaces();
    renderRoads();
    renderMy();
    renderCredits();
    $$(".wa-link").forEach(function (a) { a.href = waUrl(t("msg.general")); });
  }

  function setLang(next) {
    if (next !== "hi" && next !== "en") return;
    lang = next;
    try { localStorage.setItem("py_lang", lang); } catch (e) { /* storage off */ }
    applyLang();
  }

  /* ---------- Wiring ---------- */

  function wire() {
    $$(".lang-btn").forEach(function (b) { b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); }); });

    $$('input[name="qsvc"], input[name="svc"]').forEach(function (r) {
      r.addEventListener("change", function () {
        if (!r.checked) return;
        state.svc = r.value;
        state.kind = service(r.value).kinds[0] || "";
        syncControls();
      });
    });

    $$(".stepper").forEach(function (s) {
      var key = s.getAttribute("data-key");
      $$("[data-step]", s).forEach(function (b) {
        b.addEventListener("click", function () {
          var next = state[key] + (+b.getAttribute("data-step"));
          state[key] = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], next));
          syncControls();
        });
      });
    });

    $$("#qDate, #bDate").forEach(function (inp) {
      inp.addEventListener("change", function () { if (parse(inp.value)) { state.date = inp.value; syncControls(); } });
    });
    $$("[data-day]").forEach(function (b) {
      b.addEventListener("click", function () { state.date = iso(addDays(today(), +b.getAttribute("data-day"))); syncControls(); });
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

    $$("#openPartner, #footPartner").forEach(function (b) { b.addEventListener("click", function () { openDlg($("#partnerDlg")); }); });
    var openMy = $("#openMy");
    if (openMy) openMy.addEventListener("click", function () { renderMy(); openDlg($("#myDlg")); });
    var myClear = $("#myClear");
    if (myClear) myClear.addEventListener("click", function () {
      if (window.confirm(t("my.clearConfirm"))) { writeSaved([]); renderMy(); }
    });

    $$("dialog").forEach(function (dlg) {
      $$("[data-close]", dlg).forEach(function (b) { b.addEventListener("click", function () { closeDlg(dlg); }); });
      dlg.addEventListener("click", function (e) { if (e.target === dlg) closeDlg(dlg); });
    });

    $$(".call-link").forEach(function (a) { if (PHONE) { a.href = "tel:" + PHONE; a.hidden = false; } });
    $$(".wa-link").forEach(function (a) { a.hidden = !WA; });
    $$("[data-nodesk]").forEach(function (n) { n.hidden = !!WA; });

    /* Phone action bar: stay out of the way while the request card itself is on screen. */
    var bar = $(".bar");
    if (bar && quick && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        bar.setAttribute("data-away", String(entries[0].isIntersecting));
      }, { threshold: 0.35 }).observe(quick);
    }

    var year = $("#year");
    if (year) year.textContent = new Date().getFullYear();
  }

  function pickBar() {
    var params = new URLSearchParams(location.search);
    if (!params.has("pick")) return;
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

  dropOldDemoData();
  wire();
  applyLang();
  pickBar();
})();
