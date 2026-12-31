// Reloads a page left open across a deploy: the files it loads on demand are named by
// their content, and only the current deploy's are served, so its own are gone.
// Rules: docs/platforms/web.md, "Domains and deployment".

/** The board's entry script in a page's HTML. Its name changes with anything it can load. */
export function entryScript(html: string): string | null {
  return /<script[^>]*\ssrc="([^"]*\/_astro\/[^"]+\.js)"/.exec(html)?.[1] ?? null;
}

/**
 * After a file didn't load: `reload` when the site now serves another version of this page, or when the site
 * couldn't be reached before (`missed`) and now can. `wait` while it can't be reached: ask again later. `stay` when
 * reloading wouldn't help, or already happened for that version in this tab (`reloaded`).
 */
export function afterFailure(
  mine: string | null,
  served: string | null | undefined,
  missed: boolean,
  reloaded: unknown,
): "reload" | "wait" | "stay" {
  if (served === undefined) return "wait";
  if (!mine || !served || served === reloaded) return "stay";
  return served !== mine || missed ? "reload" : "stay";
}

const TRIED = "reloadedFor";

/** Reloads the page if that brings back a file that didn't load. True: ask again once the network answers. */
export async function recoverPage(missed: boolean): Promise<boolean> {
  const mine = document.querySelector('script[src*="/_astro/"]')?.getAttribute("src") ?? null;
  let served: string | null | undefined;
  try {
    const res = await fetch(location.pathname, { cache: "no-cache" });
    if (res.ok) served = entryScript(await res.text());
  } catch {
    // Offline: reloading now would lose the page.
  }
  // Kept in the tab's history entry, which a reload keeps too.
  const state = (history.state ?? {}) as Record<string, unknown>;
  const next = afterFailure(mine, served, missed, state[TRIED]);
  if (next === "reload") {
    history.replaceState({ ...state, [TRIED]: served }, "");
    location.reload();
  }
  return next === "wait";
}
