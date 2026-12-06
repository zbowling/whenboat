# Telemetry: anonymous route counts

**Purpose.** The owner wants to know which terminal pairs people use and
roughly where they use WhenBoat. The design answers exactly those two
questions and nothing else.

## What is sent

At most one event per terminal pair per device per day, and only while
"Share anonymous route counts" is on. It's on by default, with a toggle in
Settings (an owner decision, listed in the release checklist).

```http
POST /v1/telemetry
Content-Type: application/json

{"schema":1,"platform":"ios","appVersion":"1.0.0",
 "events":[{"type":"route","region":"sfbay","from":"sf-ferry-building","to":"alameda-seaplane","source":"commute"}]}
```

- `source` is `commute`, `browse` or `reminder`.
- The batch has no device ID, user ID, install ID, cookie, timestamp from
  the device, commute times, access minutes or location.
- The web sends the same body with `fetch(…, { method: "POST", keepalive:
  true, credentials: "omit", referrerPolicy: "no-referrer" })` and
  `Content-Type: application/json`, not `sendBeacon`. Because the API is on
  a different origin and a JSON body isn't a CORS "simple" request, the
  browser first sends a **CORS preflight** (`OPTIONS /v1/telemetry`, no
  body, no cookies) and only sends the POST if the API allows it. The
  preflight reveals the same request metadata as any request (IP, user
  agent, `Origin`) and nothing else. `keepalive` lets the POST finish if the
  tab closes; failures are ignored and never retried.
- The web skips sending when `navigator.globalPrivacyControl` is true, and
  the server also drops requests carrying `Sec-GPC: 1`.

## What the edge adds

`whenboat-api` writes one Workers Analytics Engine data point with:

- the fields above
- `country`, `region` and `city` from Cloudflare's IP geolocation
  (`request.cf`), with precision set by `TELEMETRY_GEO_PRECISION`
  (`country|region|city`)

The IP address itself is not written. The request body is not logged.
Workers Logs is off by default in production; if the owner enables it,
request metadata for the preflight and the POST is logged for the
configured retention (never the body).

## What this does not do

- It doesn't link events across days or routes. There is no identifier to
  link them with.
- It doesn't learn home or work location. It records terminal pairs only,
  and "city" is IP geolocation of the network the request came from.
- It doesn't track across apps. There's no ATT prompt because there's
  nothing to track.

## Disclosures this creates (owner must confirm)

- **App Store privacy:** "Data Not Linked to You". It covers *Product
  Interaction* (analytics) and *Coarse Location* (analytics; IP-derived,
  server-side). Tracking: **No**.
- **Google Play Data safety:** Approximate location and App interactions
  are collected, not shared, processed ephemerally where possible, and the
  user can turn collection off. Data is encrypted in transit (HTTPS in
  production).
- **Privacy policy:** a telemetry section describes exactly this.
- **Retention:** whatever the Workers Analytics Engine plan retains. Verify
  the current retention on Cloudflare's docs at release time and state it.
  Don't guess.
