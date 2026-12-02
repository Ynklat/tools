(function () {
  try {
    var gf = document.createElement("link");
    gf.rel = "stylesheet";
    gf.href = "https://" + ["fonts", "googleapis", "com"].join(".")
      + "/css2?family=Inter:wght@400&family=Noto+Serif+SC:wght@400;500;600&family=Plus+Jakarta+Sans:wght@700&display=swap";
    document.head.appendChild(gf);

    var s = matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light";
    var t = localStorage.getItem("site-theme");
    var b = localStorage.getItem("site-theme-sys");
    if (t && (t === s || b !== s)) {
      localStorage.removeItem("site-theme");
      localStorage.removeItem("site-theme-sys");
      t = null;
    }
    if ((t || s) === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.content = "#14111f";
    }
  } catch (e) {}
})();
