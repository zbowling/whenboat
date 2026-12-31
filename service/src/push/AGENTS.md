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
