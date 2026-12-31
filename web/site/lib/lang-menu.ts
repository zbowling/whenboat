// The header's language menu (components/LangMenu.astro) is a native
// <details>; this adds what a menu button is expected to do: Escape closes
// it and returns focus to its button, and a click or focus outside closes it.
// Rules: docs/localization.md.
for (const menu of document.querySelectorAll<HTMLDetailsElement>("details[data-lang-menu]")) {
  const summary = menu.querySelector("summary");
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    menu.open = false;
    summary?.focus();
  });
  const outside = (event: Event) => {
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  };
  document.addEventListener("click", outside);
  document.addEventListener("focusin", outside);
}
