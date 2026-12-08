// The private beta's emails: the welcome (TestFlight links) and the owner's
// rare updates. Pure and import-free on purpose: the Worker uses it, and so do
// the owner's scripts (site/scripts/beta-*.mjs), which Node runs directly.
// Runbook: docs/marketing/beta-signup.md.

/** The public TestFlight links (docs/release/testflight.md). Anyone may join; they're shared freely. */
export const TESTFLIGHT = {
  whenboat: "https://testflight.apple.com/join/ZcWqUUXm",
  woodstock: "https://testflight.apple.com/join/QN61Fvu9",
} as const;

/** The platforms the form offers, in the order they're stored and shown. */
export const PLATFORMS = ["iphone", "mac", "android"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** The sender's display name. The address is the BETA_FROM var. */
export const FROM_NAME = "WhenBoat";
export const DEFAULT_FROM = "beta@whenboat.com";
export const DEFAULT_SITE_URL = "https://whenboat.com";

/** A 128-bit token, as 32 lowercase hex digits. */
export const TOKEN_RE = /^[0-9a-f]{32}$/;

export interface Message {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

/** Each person's own one-click unsubscribe address. */
export function unsubscribeUrl(siteUrl: string, token: string): string {
  if (!TOKEN_RE.test(token)) throw new Error("bad unsubscribe token");
  return `${siteUrl.replace(/\/+$/, "")}/api/beta/unsubscribe?token=${token}`;
}

/** RFC 2369 and RFC 8058 (one-click) headers, as Cloudflare Email Service accepts them (an https URI). */
export function unsubscribeHeaders(url: string): Record<string, string> {
  return { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const htmlDoc = (body: string) =>
  `<!doctype html><html lang="en"><body style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #0b2545;">${body}</body></html>`;
const p = (inner: string) => `<p>${inner}</p>`;
const a = (href: string, label: string) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;

/** The platforms column ("iphone,mac") as a set, ignoring anything unknown. */
export function parsePlatforms(column: string | null | undefined): Platform[] {
  const chosen = new Set((column ?? "").split(","));
  return PLATFORMS.filter((x) => chosen.has(x));
}

/**
 * The welcome: thanks, both TestFlight links, the TestFlight app line, the
 * Android line only for someone who chose Android and asked for updates, and
 * their own unsubscribe link (also in the List-Unsubscribe headers).
 */
export function welcomeMessage(opts: {
  platforms: readonly Platform[];
  updates: boolean;
  unsubscribeUrl: string;
}): Message {
  const android = opts.updates && opts.platforms.includes("android");
  const text = [
    "Thanks for signing up for the WhenBoat beta.",
    `WhenBoat for iPhone, iPad and Mac:\n${TESTFLIGHT.whenboat}`,
    `Woodstock by WhenBoat, for the Oakland–Alameda Water Shuttle (iPhone and iPad):\n${TESTFLIGHT.woodstock}`,
    "Open a link on your iPhone, iPad or Mac. You'll need Apple's free TestFlight app; the link shows you where to get it.",
    ...(android ? ["WhenBoat for Android isn't in the beta yet. We'll email you when it's ready."] : []),
    ...(opts.updates ? ["You asked for occasional updates, so we'll write now and then. Not often."] : []),
    `Stop these emails: ${opts.unsubscribeUrl}`,
    "WhenBoat · https://whenboat.com",
  ].join("\n\n");
  const html = htmlDoc(
    [
      p("Thanks for signing up for the WhenBoat beta."),
      p(`WhenBoat for iPhone, iPad and Mac:<br>${a(TESTFLIGHT.whenboat, TESTFLIGHT.whenboat)}`),
      p(
        `Woodstock by WhenBoat, for the Oakland–Alameda Water Shuttle (iPhone and iPad):<br>${a(TESTFLIGHT.woodstock, TESTFLIGHT.woodstock)}`,
      ),
      p(
        "Open a link on your iPhone, iPad or Mac. You'll need Apple's free TestFlight app; the link shows you where to get it.",
      ),
      ...(android ? [p("WhenBoat for Android isn't in the beta yet. We'll email you when it's ready.")] : []),
      ...(opts.updates ? [p("You asked for occasional updates, so we'll write now and then. Not often.")] : []),
      p(`${a(opts.unsubscribeUrl, "Stop these emails")} · ${a("https://whenboat.com", "whenboat.com")}`),
    ].join(""),
  );
  return { subject: "Your WhenBoat beta links", text, html, headers: unsubscribeHeaders(opts.unsubscribeUrl) };
}

/**
 * An owner-written update for one person: their text (and HTML, if given)
 * with a footer saying why they get it and their own unsubscribe link.
 */
export function updateMessage(opts: {
  subject: string;
  text: string;
  html?: string | undefined;
  unsubscribeUrl: string;
}): Message {
  const why = "You're getting this because you signed up for the WhenBoat beta at whenboat.com and asked for updates.";
  const text = `${opts.text.trimEnd()}\n\n—\n${why}\nStop these emails: ${opts.unsubscribeUrl}\n`;
  const body =
    opts.html ??
    opts.text
      .trim()
      .split(/\n\s*\n/)
      .map((para) => p(escapeHtml(para).replace(/\n/g, "<br>")))
      .join("");
  const html =
    opts.html && /<\/body>/i.test(opts.html)
      ? opts.html.replace(
          /<\/body>/i,
          `${p(`${escapeHtml(why)} ${a(opts.unsubscribeUrl, "Stop these emails")}`)}</body>`,
        )
      : htmlDoc(`${body}<hr>${p(`${escapeHtml(why)} ${a(opts.unsubscribeUrl, "Stop these emails")}`)}`);
  return { subject: opts.subject, text, html, headers: unsubscribeHeaders(opts.unsubscribeUrl) };
}
