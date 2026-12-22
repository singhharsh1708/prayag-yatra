/* Runs in <head> before first paint: sets language and look on <html>
 * so the page does not flash the wrong one. */
(function () {
  var cfg = window.PY_CONFIG || {};
  var params = new URLSearchParams(location.search);
  var looks = ["sangam", "mela", "ota"];
  var langs = ["hi", "en"];

  var look = params.get("look");
  if (looks.indexOf(look) === -1) look = looks.indexOf(cfg.look) === -1 ? "sangam" : cfg.look;

  var lang = params.get("lang");
  if (langs.indexOf(lang) === -1) {
    try { lang = localStorage.getItem("py_lang"); } catch (e) { lang = null; }
  }
  if (langs.indexOf(lang) === -1) lang = langs.indexOf(cfg.defaultLang) === -1 ? "hi" : cfg.defaultLang;

  var root = document.documentElement;
  root.setAttribute("data-look", look);
  root.setAttribute("lang", lang);
  root.className += " js";
})();
