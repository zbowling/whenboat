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
