# The board's browser tests

These Playwright tests open the built board in a real browser and check what a rider sees, hears and sends. A rule that needs no
page belongs in `../test/`, which is much faster. The other two sites have their own, in `../site/e2e/` and `../admin/e2e/`.
Start with [`board.spec.ts`](board.spec.ts), and with [`support/board.ts`](support/board.ts), which opens the board for the
specs. What each spec covers is in [web.md](../../docs/platforms/web.md#tests).

## Run them

- Install both browsers first: `npx playwright install chromium webkit`.
- `npm run test:e2e` builds the board with an API host that doesn't exist, and serves `dist/` through `wrangler dev`, so the real
  `_headers` and 404 apply.
- It runs two projects: `e2e` (Chromium, every spec) and `webkit` (`iPhone 15`, `row-tap.spec.ts` only: row taps can break in
  WebKit alone).
- `BOARD_PORT=…` moves the server off 8791, to run beside another checkout.

## Screenshots

- `npm run screenshots` is a third project (`screenshots.spec.ts`). It writes `../../docs/screenshots/web/*.png`, and its
  assertions run in CI. Run it after any board change.
- `SCREENSHOT_DIR` sends the pictures elsewhere. `verify.sh web` sets it to a temporary folder, so the checked-in ones stay as
  they are.

## Data

- `support/api.ts` answers every API request. Its data is synthetic and comes from the service's fixtures
  (`support/mock-data.ts`).
- `support/two-operators.ts` is the data for a region with two operators (`operators.spec.ts`).
- `privacy.spec.ts` fails on a request that has no row in [inventory.md](../../docs/privacy/inventory.md).

## Traps

- The fake clock stands at exactly 16:48:00.000. One millisecond later the board correctly reads `Leave here in 11 min`, because
  the count rounds down.
- axe needs real timers. Call `page.clock.resume()` before analyzing.
- Headless Chromium reports `Notification.permission` as `denied`. The tests stub it.
- CI runs on Linux, where Helvetica resolves to another font with other widths. A spec never pins a count of wrapped lines that
  the font decides.

<!-- files -->

Up: [web](../AGENTS.md)

<!-- /files -->
