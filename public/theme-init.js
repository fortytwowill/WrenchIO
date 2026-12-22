// Sets the colour scheme before the first paint, so a dark-theme user never sees a white flash.
// A separate file because the content security policy allows no inline scripts.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem("mantine-color-scheme-value");
  } catch (e) {}
  var scheme =
    saved === "light" || saved === "dark" ? saved : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-mantine-color-scheme", scheme);
})();
