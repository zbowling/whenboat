# WhenBoat service

Read-only data service for WhenBoat: imports operator GTFS (SF Bay Ferry first),
publishes immutable, versioned day files to R2, and serves them through a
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
- Agent/contributor map and invariants: [AGENTS.md](AGENTS.md)

Timetable data: San Francisco Bay Ferry (license UNVERIFIED — see operations.md). Fixture feeds in `fixtures/feeds/` are synthetic.
