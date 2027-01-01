# Address search

Finds an address, a street or a place while a rider types it, so that a pick
can stand in for a pin on the map ([arrive-by.md](arrive-by.md)). The service
answers from an index of its own: no other company's search is asked, and
there is no database. The address field over the
pin's map asks it ([design](../design/arrive-by.md#the-sheets)).

## The question and the answer

`POST /v1/regions/{region}/search`
([contract](../../service/contracts/openapi.yaml)) with `{"text": "2263 santa"}`,
up to 120 characters. The answer has up to six results, best first, each with
a `kind`:

| `kind` | What the point is |
|---|---|
| `address` | The house number that was typed |
| `near` | The closest number the index has on that street, within 200, named in `name` |
| `street` | A point on the street: the number isn't known, or none was typed |
| `place` | A named place |

`detail` is the city, after a place's street address. `attribution` is shown
wherever results are.

- The last word may be unfinished, unless a space or a comma follows it.
- An apartment, a floor, the state, and a ZIP code starting with 94 or 95 with
  what follows it are ignored.
- `St` and `Street`, `N` and `North`, `1st` and `First` are the same word.
- A longer word may have one slip: a letter wrong, missing, extra, or two
  swapped. Slips are tried only when nothing fits as typed. The first letters,
  up to three, have to be right in one of the words: the index is read by them.
- `10B` finds `10B`. Where the street has `10A` instead, that is the closest
  number.
- When a city fits no street of the name, the words after the name are dropped.

## For a client

- Ask after a short pause in the typing, about 200 ms, and from the third
  character. Drop an answer that arrives after a newer question.
- Offline, or when the service answers `404`, hide the field. The pin on the
  map works without it.
- For `near` and `street`, show the map so that the rider can move the pin.

## What is kept

Nothing. The text comes in the request's body, so it is in no web address and
in none of the request analytics that hold addresses. No cache holds an
answer, no error repeats the text, and nothing is counted or logged. Each
question counts against the client's allowance
([api.md](../api.md#rate-limit)), whose key is the IP address, never stored.

## The index

Two objects in the API's bucket:

- `search/{region}-{hash}.bin`: names in parts, and each street's house
  numbers. A part holds every name with a word that starts with the part's
  letters, best first. A part with over 1,200 names keeps the best of them,
  and longer prefixes have parts of their own, up to seven letters, where a part
  keeps the best 4,000. Only the commonest words fill one, and a name is found by
  its other words too.
- `search/{region}.json`: which file is in use, where its parts are, and the
  dates of the data. The API keeps it in memory for ten minutes.

An answer reads about five byte ranges. The format is in
[`index-format.ts`](../../service/src/lib/search/index-format.ts), the search
in [`search.ts`](../../service/src/lib/search/search.ts).

What comes first is a match's quality plus a weight: how close the name is to
a ferry terminal, how many houses a street has, and how well known a place is
(its kind, its size on the map, whether it has a Wikidata entry).

## The data

| Source | What |
|---|---|
| OpenStreetMap | Streets, house numbers, places and city boundaries |
| [Overture Maps](https://docs.overturemaps.org/attribution/), `addresses` | House numbers from the address lists of San Francisco, Alameda, Contra Costa, Marin, Napa, San Mateo, Santa Clara, Solano and Sonoma counties |
| Overture Maps, `places` | Businesses and other places the map lacks |

The index covers the box the router covers, so every result can be timed. The
map's names and points win over a list's.

Built from the map of 2026-12-31 and Overture's 2026-12-16 release, it holds
92,334 streets with 2.17 million house numbers and 427,341 places in 199 MB.
An index built from the map of 2026-12-27 was checked with 2,000 business addresses from Overture's places within 12 km of a
terminal: 90% gave the exact number within 200 m of the listed point, and 95%
that or the nearest number. Of 56 places a visitor would look for, 54 came
first and the others were in the list. The right address is in the list after
a median of 7 characters.

Building and uploading it:
[operations.md](../operations.md#the-address-search-index).

<!-- files -->

## Code that follows this page

- **Apple:** [PlaceSearch.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/PlaceSearch.swift)
- **Android:** [PlaceSearch.kt](../../android/app/src/main/kotlin/dev/whenboat/app/data/PlaceSearch.kt)
- **Service:** [address-search.ts](../../service/tools/address-search.ts), [index-format.ts](../../service/src/lib/search/index-format.ts), [search-rows.ts](../../service/tools/lib/search-rows.ts), [search.ts](../../service/src/api/search.ts), [search.ts](../../service/src/lib/search/search.ts), [words.ts](../../service/src/lib/search/words.ts)

<!-- /files -->
