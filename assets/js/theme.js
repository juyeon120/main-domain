// 깜빡임을 막으려고 <head>에서 바로 실행한다
(() => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    let t = null;
    try { t = localStorage.getItem("theme"); } catch {}
    document.documentElement.dataset.theme = t || (dark.matches ? "dark" : "light");
  };
  apply();
  dark.addEventListener("change", apply);
  document.addEventListener("click", (e) => {
    if (!e.target.closest?.("[data-theme-toggle]")) return;
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("theme", next); } catch {}
    document.documentElement.dataset.theme = next;
  });
})();