// The beta form's enhancement (index.astro, #beta). Without JavaScript the
// form posts to /api/beta and the Worker answers with /beta/thanks; with it,
// the same fields go as JSON with fetch, and the thanks (from the page's
// <template id="beta-thanks">) or a problem appears in place, in the polite
// live region #beta-status. Same origin only (connect-src 'self'); nothing is
// stored in the browser.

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

/** The same words as /beta/try-again. */
export const PROBLEM = "That didn't go through. Check your email address and try again in a minute.";

export function enhance(form: HTMLFormElement, status: HTMLElement, thanks: HTMLTemplateElement): void {
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (button?.disabled) return;
    if (button) button.disabled = true;
    status.textContent = "";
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
        form.hidden = true;
        status.replaceChildren(thanks.content.cloneNode(true));
      })
      .catch(() => {
        status.textContent = PROBLEM;
      })
      .finally(() => {
        if (button) button.disabled = false;
      });
  });
}

const form = document.getElementById("beta-form");
const status = document.getElementById("beta-status");
const thanks = document.getElementById("beta-thanks");
if (form instanceof HTMLFormElement && status && thanks instanceof HTMLTemplateElement) enhance(form, status, thanks);
