# Prose: docs, READMEs, AGENTS.md, skills

## Lead with the point

- Put the answer in the first sentence of the page, the section and the
  paragraph. The reader may stop there.
- Give each paragraph one topic. If a paragraph needs a "Also:" halfway
  through, split it.
- End on the most concrete sentence or on the next step, not on a summary
  or a slogan.

## Say it plainly

| Instead of | Write |
|---|---|
| utilize, leverage | use |
| facilitate, enable | let, help |
| showcase, demonstrate | show |
| serves as, acts as, stands as | is |
| in order to | to |
| made a decision to | decided to |
| is able to | can |
| a number of | some, or the number |
| robust, seamless, crucial, pivotal | the specific fact, or nothing |

Address the reader as "you". Don't use "please", "simply", "easy" or
exclamation marks in instructions.

## Cut these tells

- Openers that announce a point instead of making it: "It's worth noting",
  "Here's the thing", "At its core", "When it comes to".
- Words that add only emphasis: really, truly, actually, just, literally,
  fundamentally.
- "Not X, it's Y" when nobody said X. State Y.
- A trailing "-ing" clause that pretends to explain: ", ensuring riders
  never miss a boat". Give the actual effect, or cut it.
- Groups of three by reflex. Use the real number of items.
- Dramatic fragments ("Calm. Offline. Yours.") and a punchy last line on
  every paragraph.
- Bold used for emphasis mid-sentence, and bullets for what is really one
  sentence.
- Recaps: "In short", "Overall", "To summarize".
- One tell on its own is normal writing. Act when several cluster.

## Keep sentences short

- Aim for under about 30 words. Treat anything over 50 words as a bug.
- Allow one parenthetical per sentence at most. A sentence with three
  brackets, two colons and a semicolon is a paragraph in disguise.
- Don't stack qualifiers ("on iPhone, iPad, Android and the web board, in
  WhenBoat and Woodstock and every language, since …"). If the scope is
  "everywhere", say "on every surface" and link
  [docs/surfaces.md](../../../../docs/surfaces.md).
- Move the detail that only some readers need into the page that owns it,
  and link that page.

## Write timelessly

Product docs describe what is built, in the present tense.

- Avoid "currently", "now", "new", "for now", "soon", "yet", "eventually",
  "later" and "existing". If something isn't built, say "not built" once,
  in `docs/state.md` or `docs/ideas.md`.
- Dates belong in `CHANGELOG.md`, `docs/state.md`, `docs/testing.md`,
  `docs/release/testflight.md` and the decision records in
  `docs/product.md`. Other pages state the rule, not when it arrived.
- Don't describe plans in a page about what exists. Plans and ideas go in
  `docs/ideas.md`.

## Record decisions as rules

A decision becomes the rule it set. Who made it, the chat it came from and
the date stay out of the sentence.

- Before: "The owner asked to 'keep this simple for this initial release'.
  Five pieces:"
- After: "v1 has five pieces:"

When the reason matters, give the reason, not the person: "No labels on
screen: the journey line and the footnote already name the mode." If a
decision is still open, list it once under "Open owner decisions" in
`docs/state.md`, rather than in every page that touches it.

## Unverified facts

Don't sprinkle `UNVERIFIED` through pages and comments. Each gap gets one
line in `docs/testing.md` ("Needs a runner or a human"). Elsewhere, say what
was checked and where ("checked by unit tests; not run on a phone"), or link
that line.

## Legal and data sources

Write only facts: the source, its URL, how it is fetched, when it was
checked, and the attribution line. Never write whether something is
allowed, licensed, copyrightable or risky, never summarize another party's
terms, and never draft letters asking for permission. The license texts and
notices (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, the licenses pages)
are the only places for license names. The published terms and privacy
pages belong to the owner, and only the owner changes them.

## WhenBoat words

Use one name for each thing:

- **WhenBoat** and **Woodstock by WhenBoat** (shortened to Woodstock after
  the first use). Never "the app" for both.
- **the web board** (whenboat.app) and **whenboat.com** (the marketing
  site).
- **the engine** (the Swift, Kotlin and TypeScript implementations of one
  spec), **the fixtures** (`service/fixtures/`), and **the service** (the
  API and ingest Workers).
- Rider-facing names, in backticks, exactly as the engine or UI shows them:
  `Getting there`, `Near you`, `On my way`, `Arrive early`, `Leave here in 12 min`.
- "rider", not "user". "terminal", not "station" (unless you mean the GTFS
  field).

## Guardrails

- Leave facts, numbers, URLs, code, commands and quoted strings exactly as
  they are.
- Don't invent a fact to replace a vague one. Ask, or cut the claim.
- Keep the author's voice, including bluntness.
- Reread the rewrite for the same tells, because a fix can bring back the
  old rhythm with new punctuation.
