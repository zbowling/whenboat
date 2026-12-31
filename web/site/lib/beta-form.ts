// The beta form's enhancement (views/Home.astro, #beta). Without JavaScript the
// form posts to /api/beta and the Worker answers with /beta/thanks; with it,
// the same fields go as JSON with fetch. A short thanks (or the problem)
// goes in the polite live region #beta-status; on success the form is hidden,
// the thanks and links (the page's <template id="beta-thanks">) appear in
// #beta-done, and focus moves to them, so keyboard and screen-reader users
// keep their place. Same origin only (connect-src 'self'); nothing is stored
// in the browser.
// Rules: docs/marketing/beta-signup.md.

export interface BetaFields {
  email: string;
  platforms: string[];
  updates: boolean;
  website: string;
}

/** The form's fields as the Worker reads them from JSON (site/worker/beta.ts parseSignup). */
export function fieldsOf(form: HTMLFormElement): BetaFields {
  const data = new FormData(form);
  const str = (name: string) => {
    const v = data.get(name);
    return typeof v === "string" ? v : "";
  };
  return {
    email: str("email"),
    platforms: data.getAll("platform").filter((v): v is string => typeof v === "string"),
    updates: data.get("updates") !== null,
    website: str("website"),
  };
}

/**
 * The live region's words on success (the same as /beta/thanks), in English.
 * A page in another language gives its own on the form (data-thanks,
 * data-problem; site/i18n/strings).
 */
export const THANKS = "Thanks. You're on the list.";
/** The same words as /beta/try-again. */
export const PROBLEM = "That didn't go through. Check your email address and try again in a minute.";

export function enhance(
  form: HTMLFormElement,
  status: HTMLElement,
  done: HTMLElement,
  thanks: HTMLTemplateElement,
): void {
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const thanksWords = form.dataset.thanks ?? THANKS;
  const problemWords = form.dataset.problem ?? PROBLEM;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (button?.disabled) return;
    if (button) button.disabled = true;
    status.textContent = "";
    status.classList.remove("font-bold", "text-ink");
    fetch(form.action, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(fieldsOf(form)),
      credentials: "omit",
    })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (!res.ok || typeof body !== "object" || body === null || !("ok" in body) || body.ok !== true)
          throw new Error("not ok");
        status.textContent = thanksWords;
        status.classList.add("font-bold", "text-ink");
        done.replaceChildren(thanks.content.cloneNode(true));
        form.hidden = true;
        done.querySelector<HTMLElement>("[data-focus]")?.focus();
      })
      .catch(() => {
        status.textContent = problemWords;
      })
      .finally(() => {
        if (button) button.disabled = false;
      });
  });
}

const form = document.getElementById("beta-form");
const status = document.getElementById("beta-status");
const done = document.getElementById("beta-done");
const thanks = document.getElementById("beta-thanks");
if (form instanceof HTMLFormElement && status && done && thanks instanceof HTMLTemplateElement)
  enhance(form, status, done, thanks);
