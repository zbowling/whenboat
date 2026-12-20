// The rider's Light or Dark choice (Settings → Display), applied before the page
// paints so it never flashes the other theme. Automatic leaves the system's.
// src/lib/client/theme.ts owns the setting; this only reads it.
try {
  var t = localStorage.getItem("wb:theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch (e) {
  // Storage blocked: the system's theme.
}
