# Golden fixtures

These are hand-reviewable JSON cases that every WhenBoat implementation must
pass: Swift, Kotlin and TypeScript. They are independent of networking. The
service owns them, and each client test suite reads them from here by
relative path.

| Path                                         | What it pins                                                                                                                                                                    | Consumers                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `scenarios/*.json` (`index.json` lists them) | The leave-time answer: state, chosen sailing, exact leave-by instant, seconds remaining, next option, missed sailing, estimate label, and every display string in 12 h and 24 h | Apple, Android, web                        |
| `direction/cases.json`                       | Automatic morning/evening choice, windows, manual override expiry                                                                                                               | Apple, Android, web                        |
| `reminders/cases.json`                       | "Catch this boat": reminder key, alert instant, notification text, confirmation, too-late and cancelled handling                                                                | Apple, Android, web                        |
| `estimates/cases.json`                       | Optional walking estimate (path distance and pace, rounded up), the bay-crossing distance trap, drive-time parking question                                                     | Apple, Android, web                        |
| `boards/cases.json`                          | Offline board building from day files + realtime: stop order, pickup/drop-off, realtime joins, coverage                                                                         | Apple, Android, web, service `/departures` |
| `feeds/`, `realtime/`                        | GTFS and GTFS-RT inputs for the importer and poller                                                                                                                             | service                                    |

Must-know cases:

- `evening-12-min`: the 17:20 sailing with a 15-minute walk and a 5-minute
  margin gives a 17:00 leave-by, so at 16:48 the answer is "Leave in 12 min".
- `evening-delay-keeps-leave-time`: a predicted 17:28 still yields 17:00.
- `evening-cancelled-selects-next`: cancelling the 17:20 selects the 18:05.
- `leave-now-25-seconds`, `deadline-*`: the exact second on both sides of
  the deadline.
- `bay-crossing-distance-trap` (estimates): coordinates never produce an ETA.
- `expired-coverage`, `no-verified-timetable-tomorrow`, `unknown-coverage`,
  `weekend-no-service`, `holiday-no-service`: expired data is never confused
  with no service.

All fixture boards have `schedule.synthetic: true`. Fixture data is never
served as a production fallback.

## Editing

The JSON is generated from the literal definitions in `build.mjs`. The
expectations there are hand-written, not computed by any implementation.

```bash
node service/fixtures/build.mjs          # regenerate
node service/fixtures/build.mjs --check  # CI: fail if JSON and build.mjs drift
```

Adding a case:

1. Write the expectation by hand.
2. Regenerate the JSON.
3. Make all three clients pass:
   - web: `cd web && npm test`
   - Apple: `cd apple/WhenBoatKit && swift test`
   - Android: `cd android && ./gradlew :core:test`
