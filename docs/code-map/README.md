# The code map

Every sizeable code folder has a guide, and the docs and the code link to each
other both ways. Start at the root [AGENTS.md](../../AGENTS.md) and read down:
product, folder, file. Stop when you know enough.

| From | You reach |
|---|---|
| A folder's `AGENTS.md` | The guide above, the guides below, and each file under the doc it follows |
| A page in `docs/` | The code that follows it, by product, at the end of the page |
| A source file | Its doc, named in the comment the file opens with |
| A step in [flows/](../flows/README.md) | The function that carries it out on each platform |

## When you add or change a file

Open it with a comment that says in one sentence what the file does, and name
the page it follows:

```swift
/// The fastest and slowest pace a rider can set, and what each does to a walk.
/// Rules: docs/domain/commute-model.md.
```

Then run `make code-map`. It takes the first sentence into the folder's guide
and puts the file under its doc. If no page covers what the file does, write
the rule down first: a new section is usually enough.

A folder needs a guide of its own at 8 source files. `make code-map` starts one
with a `TODO` line. Replace it with a few sentences: what the folder is for,
what doesn't belong in it, and where to start reading. The guide above shows
its first sentence. Don't edit between `<!-- files -->` and `<!-- /files -->`
by hand. If a rebase conflicts there, take either side and run `make code-map`.

## Code that only tests call

The three engines pass the same fixtures, so a function can be right on every
platform and still never reach a rider. `make code-map-check` fails when no app
code uses an engine name. Use it, delete it, or say why it stays, in the comment
above it or in the file's opening comment:

```ts
/** Not called by the app: the web has no voice assistant. The phones' words are checked against this. */
```

It compares names, so two things with one name can hide each other.

## What the check covers

`make code-map-check` runs in the `flows` workflow and in `make verify`. It fails
when:

- a folder with 8 source files has no guide, or a guide still has its `TODO` line
- a source file has no opening comment, or names no page that exists
- a generated list is out of date
- a guide has a broken link, or a page names a source file that is gone
- an engine name is used by no app code and gives no reason

Tests, generated catalogs, `web/brand` and the design studies are left out. It
can't tell whether a sentence is true, so read the comment when you change the
code under it.

`code-map.mjs` writes and checks the lists, `engine-use.mjs` checks the engines,
and `code-map.test.mjs` covers both.
