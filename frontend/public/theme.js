// runs before first paint so a dark preference never flashes white
try {
  var t = localStorage.getItem("ac-theme");
  if (t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.classList.add("dark");
} catch (e) {}
// the paste shortcut is labelled by platform before paint, so the drop zone text never swaps after loading
if (/Mac|iPhone|iPad/.test(navigator.platform)) document.documentElement.classList.add("mac");
