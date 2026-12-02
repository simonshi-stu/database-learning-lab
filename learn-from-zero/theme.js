// 浅色 / 深色切换：未手动选择时跟随系统，选择后记住。
(function () {
  const root = document.documentElement, key = "learn01-theme";
  const system = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () => root.dataset.theme ? root.dataset.theme === "dark" : system.matches;
  const buttons = [...document.querySelectorAll("[data-theme-toggle]")];
  function paint() {
    for (const b of buttons) {
      const dark = isDark();
      b.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
      b.setAttribute("aria-pressed", String(dark));
      b.querySelector(".sun").hidden = !dark;
      b.querySelector(".moon").hidden = dark;
    }
  }
  for (const b of buttons) b.addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(key, next); } catch { /* 仍可切换，只是不记住 */ }
    paint();
  });
  system.addEventListener("change", () => { if (!root.dataset.theme) paint(); });
  paint();
})();
