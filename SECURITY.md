# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

- **Preferred:** GitHub private vulnerability reporting, from this
  repository's **Security** tab → **Report a vulnerability** (if that
  button isn't there, use email).
- **Or email:** hello@whenboat.com with "Security" in the subject line.

Include what you found, how to reproduce it, and what an attacker could do
with it. You'll get an acknowledgement within a few days. WhenBoat is a
one-person project, so fixes are best effort. You'll hear how the fix is
going, and you'll be credited in the release notes unless you'd rather not
be named.

Please give us a reasonable window to fix the problem before you disclose
it publicly, and don't access riders' data or degrade the service while
testing.

## Scope

In scope:

- The API and ingest Workers in [`service/`](service/)
  (`api.whenboat.com`).
- The websites built from [`web/`](web/): the departure board
  (whenboat.app) and whenboat.com, including the beta sign-up form.
- The apps in [`apple/`](apple/) and [`android/`](android/), for example a
  way to make them show a wrong departure time from tampered data, or to
  leak anything off the device.
- The GitHub Actions workflows in [`.github/workflows/`](.github/workflows/).

Out of scope:

- The ferry operators' own feeds and websites, and 511.org. Report those
  to the operator.
- Denial of service by volume, and findings that need a rooted or
  jailbroken device.
- Missing best-practice headers with no demonstrated impact.

## What WhenBoat keeps

The apps have no accounts and send no telemetry; the answer is computed on
the device. The only rider data on a server is the whenboat.com private-beta
email list. See [docs/privacy/](docs/privacy/).

## Supported versions

Only the latest release of each app and the deployed service and websites
get security fixes.
