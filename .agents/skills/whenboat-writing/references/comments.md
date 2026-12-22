# Code comments, commit messages and PR text

## A comment earns its place by saying why

Keep or write a comment when a careful reader would otherwise get it wrong:

- **A constraint:** "Round down: a late answer costs a missed boat."
- **A platform quirk:** "An explicit closure, not `set: choose`: Swift 6.3
  crashes in IRGen on the isolated method reference." (from
  `WoodstockScreen.swift`)
- **An invariant or the spec it follows:** "Delays never add time
  (AGENTS.md, invariant 4)." Link the doc, the fixture or the RFC.
- **Something that looks wrong but isn't:** deliberate ordering, a
  workaround, or a value kept for a migration ("a 0 stored by build 3 was
  that build's default, so it becomes the new default once"). A build
  number is fine when the code depends on what that build stored.
- **A regex or a non-obvious algorithm:** what it matches, or the idea in
  one line.

- **The step it carries out:** `Flow: docs/flows/answer.md#choose-the-boat`,
  last in the doc comment. Keep the line when you edit or move the code, and
  run `make flows` ([flows](../../../../docs/flows/README.md)).

Doc comments on a type or a public function say what it is for, what it
returns and what it never does. Keep them to the behavior a caller needs.

## Delete or rewrite these

| Residue | Example | Fix |
|---|---|---|
| Restating the code | `// Loop over sailings and find the next one` | Delete it. Rename the function if it isn't clear. |
| Who asked or decided | `the owner asked`, `per the owner`, `as requested` | State the rule. Link the doc that records the decision. |
| Review history | `Third review 2026-12-06:`, `(code review finding 6)`, `MARK: Review fixes` | Delete the label and keep the behavior sentence. Name a test group by what it covers. |
| Rounds, sessions, agents | `round 2`, `this session`, `the agent` | Delete it. |
| Decision dates | `(decision 2026-12-07; live-activity.md)` | Keep the link and drop the date: `(live-activity.md, "The gate")`. |
| Field reports | `Field report 2026-12-08: a fresh launch in Alameda …` | Describe the case the test pins: "A fresh launch near the destination turns the trip round." |
| Plans | `for now`, `later`, `we'll move this to Kit`, `phase 2` | Say what the code does today. Put plans in `docs/ideas.md` or an issue. |
| Status markers | `UNVERIFIED on a real phone` | Say what is checked ("checked by unit tests"), and put the gap in `docs/testing.md`. |
| Legal readings | `their terms forbid it`, `ODC-By, not confirmed` | Say where the data comes from and what the code does with it. |

A `TODO` names a concrete limitation and, ideally, an issue:
`// TODO(#123): delays aren't applied when the trip id changes mid-day.`
It is never a roadmap, and never `TODO(owner)`.

## Shorten what stays

- Keep a comment to one to three lines. If it needs a paragraph, the
  paragraph belongs in the spec, so link it.
- Cut the parenthetical history and keep the reason:
  "nothing is withdrawn first, so a refused request leaves the armed alert
  pending" (no "code review finding 6").
- Don't repeat a rule that the fixture or spec already states in full.
  Point to it: "Rule 5: trip/cases.json, `turn-*`."

## Editing comments safely

- Change only comment text. Never touch code, string resources, test names
  (Kotlin backtick names, Swift `func test…`), identifiers or fixture
  expectations in the same change.
- Keep license headers, SPDX lines and attribution lines that state
  required facts.
- Re-run the formatter and linter for the product
  (`make format-apple`, `cd android && ./gradlew spotlessApply`,
  `cd web && npm run format`, `cd service && npm run format`): line-length
  rules apply to comments too.
- Commit comment-only changes separately from behavior changes.

## Commit messages and PR text

The repo's style:

```
Area: what changed, in rider terms

Why it changed and anything a later reader needs to judge whether it still
applies. Facts only.

Signed-off-by: Name <address>
```

- `Area` is the product or layer: `Apple`, `Android`, `Web board`,
  `whenboat.com`, `Service`, `Fixtures`, `Docs`, `Tests`, `Release`.
- Write the subject as the result ("a row's tap opens the sheet it's
  aimed at"), not the activity ("fix tap handling").
- History lives here, not in comments: what a review found, which report
  led to the change, and which decision it follows. Say it plainly and
  briefly.
- There is no AI attribution of any kind, and the DCO sign-off is the only
  trailer.
- PR text: one paragraph on what and why, then how it was verified (the
  whenboat-verify table). There are no checklists of internal steps.
