# The dashboard's pages

These React components draw the operator's dashboard, one file for each page in its sidebar. What a number means and how it is worded
belongs in `../lib/`, where a test runs it without a browser. What the page may ask for is in
[`../worker/proxy.ts`](../worker/proxy.ts). Start with [`App.tsx`](App.tsx), then [`parts.tsx`](parts.tsx), which has the pieces the
pages share, and [`use-live.ts`](use-live.ts). What each page shows is in [admin.md](../../../docs/platforms/admin.md#pages).

## Rules

- Read the API through `useLive`. It asks again every 15 seconds while the page is in view, and keeps the last answer when a read
  fails.
- Ask before a change, and show the API's own preview of it.
- Charts set their sizes as SVG attributes ([`charts.tsx`](charts.tsx)), because the page allows no inline style.
- Build with the site's shadcn/ui pieces (`../../site/components/ui/`) and the tokens' colors.

<!-- files -->

Up: [web/admin](../AGENTS.md)

## Files, by the doc they follow

### [Content packs](../../../docs/domain/content-packs.md)

- [FeaturesPage.tsx](FeaturesPage.tsx): The features' switches and numbers

### [The router: travel times for a place a rider sets](../../../docs/domain/travel-router.md)

- [TravelPage.tsx](TravelPage.tsx): The Travel times page shows what the router was asked, how long answers took and how its container is doing

### [Operating the WhenBoat service](../../../docs/operations.md)

- [DownloadsPage.tsx](DownloadsPage.tsx): The Downloads page shows downloads and updates by store and version, and the releases on Google Play

### [The dashboard: admin.whenboat.com](../../../docs/platforms/admin.md)

- [AlertsPage.tsx](AlertsPage.tsx): The Alerts page lists the advisories that are up or coming, and what was pushed to phones
- [App.tsx](App.tsx): The dashboard's frame, with sign-in, the sidebar and the page picked in it
- [OverviewPage.tsx](OverviewPage.tsx): The Overview page says what needs a look, which features are off, how many devices share, and the week's use
- [UsagePage.tsx](UsagePage.tsx): The Usage page shows the devices that share counts, per day, by feature, platform or app version
- [charts.tsx](charts.tsx): The dashboard's two charts, both one color: a bar per name, and a small column per day
- [mount.tsx](mount.tsx): Puts the dashboard's React app in the page
- [parts.tsx](parts.tsx): The few pieces every page shares: sections, tables, and what a page says while it waits or when a read fails
- [use-live.ts](use-live.ts): Reads an answer of the admin API, and reads it again every 15 seconds while the page is in view

<!-- /files -->
