# Telemetry: anonymous route counts

## Status: not in v1

**Version 1 sends no route counts, on any app or site.** That covers
WhenBoat on iPhone, iPad, Mac and Apple Watch, WhenBoat for Android,
Woodstock by WhenBoat on Apple and Android, the web board (whenboat.app)
and whenboat.com.

Each platform keeps the code behind one build-time flag, **off** in v1:

| Platform | Flag |
|---|---|
| Web board | `TELEMETRY_AVAILABLE` in `web/src/lib/config.ts` |
| Apple (WhenBoat and Woodstock) | `Telemetry.available` in `apple/WhenBoatKit/Sources/WhenBoatKit/Telemetry.swift` |
| Android (WhenBoat and Woodstock) | `BuildConfig.TELEMETRY_AVAILABLE`, from `whenboat.telemetryAvailable` in `android/gradle.properties` |

While the flag is off:

- No `POST /v1/telemetry` request (and on the web no CORS preflight
  either), and no once-a-day "sent" log. A log left by an earlier build is
  removed (web: `wb:telemetry` on load; Apple: the
  `whenboat.telemetry.sent.*` markers at launch; Android: at start).
- No "Share anonymous route counts" switch, and no Settings or About copy
  that mentions route counts.
- A stored setting from an earlier build that says "on" sends nothing.
  It never counts as opting in later either: the web's `wb:prefs` schema 3
  and Android's settings schema 4 turn every earlier value off, and Apple
  stores the choice under a new key (`shareRouteCounts`) and never reads the
  old one (`telemetryEnabled`).
- Reset removes everything.
- Global Privacy Control changes nothing: there is nothing to block.

The service endpoint (`POST /v1/telemetry`, [../api.md](../api.md#telemetry))
stays deployed and unchanged; no v1 client calls it.

## If a later version brings it back

It comes back as **opt-in only**: off until the rider turns it on, and
reset turns it off again. Before that build ships, update the privacy
policy (`web/src/pages/privacy.md`, which says it will say so first), the
[data inventory](inventory.md), the store answers
([../release/store-worksheet.md](../release/store-worksheet.md): the App
Store label and Play Data safety change from "no data collected") and the
marketing copy. The design below is what the code behind the flags does.

**Purpose.** To learn which terminal pairs people use and roughly where
they use WhenBoat. The design answers those two questions and nothing
else.

### What would be sent

At most one event per terminal pair per device per day, and only while
"Share anonymous route counts" is on, which the rider has to turn on.

```http
POST /v1/telemetry
Content-Type: application/json

{"schema":1,"platform":"ios","appVersion":"1.0.0",
 "events":[{"type":"route","region":"sfbay","from":"sf-ferry-building","to":"alameda-seaplane","source":"commute"}]}
```

- `source` is `commute`, `browse` or `reminder`.
- The batch has no device ID, user ID, install ID, cookie, timestamp from
  the device, commute times, access minutes or location.
- Location, travel bands and estimates from where you are
  ([../domain/travel-time.md](../domain/travel-time.md)) never affect what's
  sent: not the body, not the `source` (there's no location `source`), and
  not whether or when an event is sent.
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

### What the edge adds

`whenboat-api` writes one Workers Analytics Engine data point with:

- the fields above
- `country`, `region` and `city` from Cloudflare's IP geolocation
  (`request.cf`), with precision set by `TELEMETRY_GEO_PRECISION`
  (`country|region|city`)

The IP address itself is not written. The request body is not logged.
Workers Logs is off by default in production; if the owner enables it,
request metadata for the preflight and the POST is logged for the
configured retention (never the body).

### What this does not do

- It doesn't link events across days or routes. There is no identifier to
  link them with.
- It doesn't learn home or work location. It records terminal pairs only,
  and "city" is IP geolocation of the network the request came from.
- It doesn't track across apps. There's no ATT prompt because there's
  nothing to track.

### Disclosures it would create (owner must confirm before it ships)

- **App Store privacy:** "Data Not Linked to You". It covers *Product
  Interaction* (analytics) and *Coarse Location* (analytics; IP-derived,
  server-side). Tracking: **No**.
- **Google Play Data safety:** Approximate location and App interactions
  are collected, not shared, processed ephemerally where possible, and
  collection is optional (the rider turns it on). Data is encrypted in
  transit (HTTPS in production).
- **Privacy policy:** a telemetry section describes exactly this, published
  before the build that sends it.
- **Retention:** whatever the Workers Analytics Engine plan retains. Verify
  the current retention on Cloudflare's docs at release time and state it.
  Don't guess.

<!-- files -->

## Code that follows this page

- **Apple:** [Telemetry.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/Telemetry.swift)
- **Android:** [Telemetry.kt](../../android/app/src/main/kotlin/dev/whenboat/app/telemetry/Telemetry.kt)
- **Web:** [telemetry.ts](../../web/src/lib/client/telemetry.ts)
- **Service:** [telemetry.ts](../../service/src/api/telemetry.ts)

<!-- /files -->
