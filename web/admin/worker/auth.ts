// Who may open the dashboard: Better Auth with GitHub, and a list of email
// addresses. There is no database. The session is an encrypted cookie, and
// the list is read again on every request, so taking an address off it (or
// changing BETTER_AUTH_SECRET) ends its sessions at once.
// Rules: docs/platforms/admin.md, "Signing in".
import { betterAuth } from "better-auth";

export interface AuthSettings {
  /** This site's own address, such as https://admin.whenboat.com. */
  siteUrl: string;
  secret: string;
  githubId: string;
  githubSecret: string;
  /** The addresses that may sign in, in lower case. */
  emails: ReadonlySet<string>;
}

const SESSION_SECONDS = 7 * 24 * 60 * 60;

/** The parts of Better Auth this site serves. Everything else it could answer is a 404. */
const SERVED = new Set([
  "POST /api/auth/sign-in/social",
  "GET /api/auth/callback/github",
  "GET /api/auth/error",
  "POST /api/auth/sign-out",
]);

export interface Auth {
  /** Sign-in, GitHub's answer and sign-out. Null for any other path. */
  handle: (request: Request) => Promise<Response> | null;
  /** The signed-in address, while it is on the list. */
  emailOf: (request: Request) => Promise<string | null>;
}

export function createAuth({ siteUrl, secret, githubId, githubSecret, emails }: AuthSettings): Auth {
  const allowed = (user: { email: string; emailVerified: boolean }) =>
    user.emailVerified && emails.has(user.email.toLowerCase());
  const auth = betterAuth({
    baseURL: siteUrl,
    secret,
    trustedOrigins: [siteUrl],
    telemetry: { enabled: false },
    socialProviders: { github: { clientId: githubId, clientSecret: githubSecret } },
    session: {
      expiresIn: SESSION_SECONDS,
      cookieCache: { enabled: true, maxAge: SESSION_SECONDS, strategy: "jwe", refreshCache: true },
    },
    // GitHub's token is used once, to read the address, and kept nowhere.
    account: { storeStateStrategy: "cookie", storeAccountCookie: false },
    onAPIError: { errorURL: "/" },
    databaseHooks: {
      user: {
        create: {
          // False sends them back to the page with ?error=….
          before: (user) => Promise.resolve(allowed(user) ? undefined : false),
        },
      },
    },
  });
  return {
    handle: (request) =>
      SERVED.has(`${request.method} ${new URL(request.url).pathname}`) ? auth.handler(request) : null,
    emailOf: async (request) => {
      const session = await auth.api.getSession({ headers: request.headers });
      return session && allowed(session.user) ? session.user.email : null;
    },
  };
}
