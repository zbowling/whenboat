# Release the npm package

`whenboat` on npm ([platforms/agents.md](../platforms/agents.md)) is released
from GitHub in two steps: a workflow sends the version to npm's staging area,
and a maintainer of the package approves it. Nothing is public before the
approval.

1. Raise the version in `web/agent/package.json` and
   `web/agent/src/version.ts` (a test keeps them equal) and merge.
2. `.github/workflows/npm-release.yml` runs on that commit: it runs the agent
   tests, builds the package, installs and runs it, and stages it. A version
   already on npm is left alone.
3. On [npmjs.com](https://www.npmjs.com/package/whenboat), open **Staged
   Packages**, review the version and approve it with 2FA, or reject it.

To run it again, use Actions → npm-release → Run workflow on `main`.

## Set up once

The workflow signs in with
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm
token is stored. In the package's settings on npmjs.com, under **Trusted
Publisher**, choose GitHub Actions and enter:

| Field | Value |
|---|---|
| Organization or user | `zbowling` |
| Repository | `whenboat` |
| Workflow filename | `npm-release.yml` |
| Environment name | leave empty |
| Allowed actions | `npm stage publish` only |

npm shows a new connection as **Pending validation** and gives a deadline,
two days on, for a first release through it.

Then, under **Publishing access**, choose **Require two-factor
authentication and disallow bypass 2fa tokens**.

## By hand

From `web/`, with Node 24: `npm run build:agent`, then `npm login` and
`npm publish` in `web/agent/`.

<!-- files -->

## Code that follows this page

- **Web:** [build.mjs](../../web/agent/build.mjs), [version.ts](../../web/agent/src/version.ts)

<!-- /files -->
