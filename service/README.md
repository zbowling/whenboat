# WhenBoat service

Read-only data service for WhenBoat: imports operator GTFS (SF Bay Ferry
first; hand transcriptions for operators that publish none), publishes
immutable, versioned day files to R2, and serves them through a
cache-friendly API Worker. Apps compute leave times on the device.

```sh
mise install && npm ci
npm test               # unit + workerd suites
npm run demo:seed      # synthetic demo data into local R2
npm run dev            # http://localhost:8787/v1/regions/sfbay/manifest
```

- API reference: [../docs/api.md](../docs/api.md) · contract: [contracts/openapi.yaml](contracts/openapi.yaml)
- Import, versioning, realtime budget, measured costs: [../docs/data-pipeline.md](../docs/data-pipeline.md)
- Deploy, rollback, secrets, alerts, usage estimates: [../docs/operations.md](../docs/operations.md)
- Posting an advisory banner (e.g. the water shuttle is out): `npm run advisory -- add …`, see [../docs/operations.md](../docs/operations.md#posting-an-advisory)
- Agent/contributor map and invariants: [AGENTS.md](AGENTS.md)

Bundled timetable: `npm run bundle` (or `make bundle-timetable`) downloads the live feed and writes
`sfbay-snapshot.deflate` (raw DEFLATE JSON: manifest, terminals, day files from yesterday to coverage end) plus a
provenance sidecar into each app, so they work before reaching the API. Format: [tools/lib/bundle.ts](tools/lib/bundle.ts).

Timetable data: San Francisco Bay Ferry and Golden Gate Ferry, from each operator's published GTFS feed; the Angel Island Tiburon Ferry and the Treasure Island Ferry, transcribed by hand from the schedules on their pages (sources in `src/regions/sfbay.ts`, transcriptions in `src/regions/transcribed/`). Fixture feeds in `fixtures/feeds/` are synthetic.
