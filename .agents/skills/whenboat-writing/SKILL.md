---
name: whenboat-writing
description: Write or edit any text that goes into the WhenBoat repo: README files, docs, AGENTS.md, code comments, commit messages, pull request text, CHANGELOG.md, store listings and release notes. Use it whenever you add or change prose or comments here, even one line, and whenever asked to clean up copy, comments, wording or "AI slop". It keeps text short, timeless and factual (no process residue such as who asked, review rounds or decision dates; no status or dates in the README; no legal speculation), and it has a scanner for the common slips. UI copy is engine strings, which follow docs/domain/leave-time.md.
---

# Writing in WhenBoat

The repository is public. Riders, contributors and agents read it, usually
in a hurry. Put the point first, in plain words, and say it once.

## Hard rules

1. **No legal analysis in public.** Never write whether data or content is
   licensed, copyrightable, permitted or risky, and never read or summarize
   another party's terms. Write the facts: the source URL, how it
   is fetched, when it was checked, and the attribution line the apps show.
   Anything else goes in `.private/` or to the owner.
2. **Comments say what the code does and why.** They never say who asked,
   who reviewed, which review or round found it, which session or agent
   wrote it, or when a decision was made. That history belongs in commit
   messages, and decisions belong in `docs/`.
3. **The README is timeless.** It has no Status, Deployed or Roadmap section,
   no dates, no build numbers and no approvals. Releases go in
   `CHANGELOG.md` and the current state goes in `docs/state.md`.
4. **Every shipped build gets a changelog entry.** Use Keep a Changelog
   format, and write each entry for riders.
5. **`UNVERIFIED` lives in two places.** Gaps go in `docs/testing.md` or
   `docs/state.md`. Anywhere else, state what was checked, or link the gap.
6. **UI copy comes from the engine.** Never rephrase "Leave here in 12 min" and
   friends ([docs/domain/leave-time.md](../../../docs/domain/leave-time.md)).
   When docs quote engine strings, they quote them verbatim in backticks.
7. **Repo hygiene still applies:** no AI attribution, no absolute local
   paths, no personal or account data
   ([open-source.md](../../../docs/release/open-source.md#keep-it-clean)).
8. **Text edits never change behavior.** Edit comments, docs and markdown
   only. Never change strings, identifiers, test names or fixture values in
   the same pass.

## How to write

- Lead with the answer. Give each paragraph one topic, and open it with
  the point.
- Use the plain word: "use" rather than "leverage", "show" rather than
  "showcase", and "is" rather than "serves as".
- Cut openers ("It's worth noting"), emphasis words ("really", "simply"),
  trailing "-ing" clauses (", ensuring …") and closing recaps.
- Keep sentences short, under about 30 words. Allow at most one
  parenthetical per sentence, and move a long aside into its own sentence or
  into the linked doc.
- Write timelessly. Avoid "currently", "now", "new", "for now", "soon",
  "later", "yet" and "we'll". Dates belong only in the changelog,
  `docs/state.md`, `docs/testing.md` and the release tables.
- Call each thing by one name, and use the product's terms: the web board,
  whenboat.com, `Getting there`, `Near you`, `On my way`, Woodstock by
  WhenBoat.
- Bluntness is fine. Make the smallest edit that works, never invent a fact
  to replace a vague one, and remember that leaving text alone is a valid
  result.
- Use sentence-case headings and no emoji. Use bullets only for real lists.

Details and the full list of tells: [references/prose.md](references/prose.md).

## By kind of text

| Text | Rules | More |
|---|---|---|
| README | What it is, one example, platforms, how it works, map, quick start, links, license. Nothing dated. | [readme-and-changelog.md](references/readme-and-changelog.md) |
| Docs page | Describe what is built. Record a decision as the rule it set, with no who or when. Keep status in `docs/state.md`. | [prose.md](references/prose.md) |
| AGENTS.md, skills | Use imperative steps. Link the doc that has the detail rather than repeating it. | [prose.md](references/prose.md) |
| Code comment | Explain why: a constraint, a platform quirk, an invariant or a spec link. Delete comments that restate the code. | [comments.md](references/comments.md) |
| Commit message | Subject: `Area: what changed for riders`. Body: why. The DCO sign-off is the only trailer. | [comments.md](references/comments.md#commit-messages-and-pr-text) |
| CHANGELOG.md | Write one plain line per change a rider or contributor would notice, under `[Unreleased]`. | [readme-and-changelog.md](references/readme-and-changelog.md#changelog) |
| Store copy, release notes | Use the rider's words and facts that are true of the build. Make no promises and no comparisons. | [store-worksheet.md](../../../docs/release/store-worksheet.md) |
| UI copy | Use engine strings only, and add them to the fixtures first. | [leave-time.md](../../../docs/domain/leave-time.md) |

Before and after, from this repo: [references/examples.md](references/examples.md).

## Check

Run the scanner on what you touched, or with no arguments for the whole
repo:

```bash
python3 -I .agents/skills/whenboat-writing/scripts/slop-scan.py [--summary] [PATH ...]
```

It prints `file:line: patterns: text` and exits 1 on any hit. It reads
comments in code and config and the text of markdown, joins a phrase
wrapped onto the next line, and never reads strings, identifiers or JSON. Fix each hit. If a hit is legitimate (a page
that states a rule names what the rule forbids), add a line with the reason
to [references/slop-allow.txt](references/slop-allow.txt). The scanner is a
net, not a proof, so read your diff as well.

## Self-check before you finish

- [ ] Does the first sentence say the point?
- [ ] Can any sentence go without losing a fact? Cut it.
- [ ] Does any line name who asked, reviewed or decided, a review round, a
      finding number, or a decision date in code?
- [ ] Is there any "for now", "currently", "new", "soon", "later" or "we'll"
      outside a dated page?
- [ ] Is there any reading of data terms, rights or risk?
- [ ] README: is it free of status, dates, build numbers and roadmap?
- [ ] Did a shipped build or a rider-visible change get its changelog line?
- [ ] Did you change a string, identifier, test name or fixture value? If
      so, revert it.
- [ ] Is the scanner clean on the paths you touched?
