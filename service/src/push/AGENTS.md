# Route alert pushes and the admin API

Sends route alert pushes to phones, and answers the admin API. This is `whenboat-push`: [`index.ts`](index.ts) is the Worker.

Deciding which alert goes to which route is pure and lives in
[`../lib/push/`](../lib/push/plan.ts), pinned by `fixtures/push`. The admin
dashboard is in `web/admin`, a client of the API here.

- **Pushes:** [`run.ts`](run.ts) has the check that runs every minute and the queue's
  consumer. [`app.ts`](app.ts) lets an Apple device register and leave
  ([contract](../../contracts/push.yaml)). [`store.ts`](store.ts) is D1, with its
  tables in [`migrations/`](../../migrations/0001_push.sql). Rules:
  [route-alerts.md](../../../docs/domain/route-alerts.md).
- **The admin API:** [`admin.ts`](admin.ts) checks the key and picks the answer
  ([contract](../../contracts/admin.yaml)). How to use it:
  [Admin API](../../../docs/operations.md#admin-api).

## Sending

- Nothing is sent unless `PUSH_ENABLED` is `"true"`. The check still keeps up with the
  alerts, so turning it on never pushes a backlog.
- A push that is owed is written to D1 before it is queued, and each try at queueing is
  counted first. So no fault repeats a push without end.
- A device token is never logged.
- A fault in the push counts never redelivers a message.

## The admin API's key

- With no key set (`ADMIN_TOKEN_SHA256`, or `ADMIN_TOKEN_SHA256_<NAME>` for another
  client), every path answers 404. Each client has its own bearer key, and the Worker
  holds only its SHA-256.
- The key is checked before the path is looked at, so a refusal says nothing about what
  exists.
- It sends no CORS headers, so a web page on another site can't call it. The dashboard
  calls it from its own Worker.

## What the admin API reads and writes

- It writes `advisories.json` and the app pack's switches in the data bucket. Nothing
  else in this Worker writes to R2.
- It never holds the app stores' keys. The ingest Worker reads the stores and answers
  over the `STORES` binding.
- Its usage counts and router counts are totals by day or month, with nothing about a
  rider.

<!-- files -->

Up: [service](../../AGENTS.md)

## Files, by the doc they follow

### [Content packs](../../../docs/domain/content-packs.md)

- [admin-flags.ts](admin-flags.ts): Answers the admin API's feature flags, the app pack's settings switched in the published index (lib/content/flags.ts)

### [Route alerts: a notification when a route has a problem](../../../docs/domain/route-alerts.md)

- [app.ts](app.ts): Answers an Apple device that says which routes to push, or that it wants none
- [run.ts](run.ts): The push Worker's scheduled check and queue consumer
- [store.ts](store.ts): The push Worker's D1 reads and writes (migrations/)

### [The router: travel times for a place a rider sets](../../../docs/domain/travel-router.md)

- [admin-router.ts](admin-router.ts): The admin API's view of the router (contracts/admin.yaml): the counts the API and router Workers keep (lib/router/use.ts), for each router this deployment is…

### [Helping improve WhenBoat: what a rider can share](../../../docs/flows/sharing.md)

- [usage.ts](usage.ts): Answers the admin API's usage counts, by day from Analytics Engine and by month from D1

### [Operating the WhenBoat service](../../../docs/operations.md)

- [admin-query.ts](admin-query.ts): Reads the days an admin API caller asks for, and answers with JSON that nothing may keep
- [admin-status.ts](admin-status.ts): The admin API's status of one region: what is published, whether the import and the live feed are keeping up, and what the push Worker is doing
- [admin-stores.ts](admin-stores.ts): The admin API's store numbers, from what the ingest Worker last read (ingest/stores.ts)
- [admin.ts](admin.ts): Checks the admin API's key and picks the answer
- [index.ts](index.ts): Workers entrypoint for whenboat-push: route alert pushes, and the devices that asked for them, and the admin API

<!-- /files -->
