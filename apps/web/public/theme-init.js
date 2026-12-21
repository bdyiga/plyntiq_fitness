// Runs before the app paints so the page never flashes the wrong theme.
// Kept as a file (not inline) because the CSP only allows scripts from 'self'.
(function () {
  var pref = "system";
  try {
    pref = localStorage.getItem("plyntiq-theme") || "system";
  } catch (e) {}
  var dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
})();
