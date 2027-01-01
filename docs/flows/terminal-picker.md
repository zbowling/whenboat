# The terminal picker

**The rider's question.** "Which ferries are there? I know where it is on a
map, not what it's called."

A tap on either stop of the route opens a sheet with a map of the ferry
terminals over the list of their names, or beside it where there is room. The
map shows where the rider is and where the ferries go. A tap on a name picks it
and closes the sheet. A tap on a dot says what it is, with a button that picks
it ([on a phone](../screenshots/web/terminal-picker.png),
[on a computer](../screenshots/web/terminal-picker-wide-dark.png)).

```mermaid
flowchart TD
  T[A tap on FROM or TO] --> S[The sheet: a map and a list]
  S --> M{The map}
  S --> L[The list: Closest to me, Near you, then each area]
  M -->|FROM, near the ferry| N[Opens on the close terminals and the rider]
  M -->|FROM, otherwise| B[Opens on the whole Bay]
  M -->|TO| R[Opens on the ferries from FROM]
  N & B & R --> D{A tap on a dot}
  D -->|one terminal| C[Its name, where its ferries go, Leave from here]
  D -->|a number| Z[The map moves closer]
  L -->|a tap on a name| P[Picked, and the sheet closes]
  C -->|the button| P
```

Rules: [commute-model.md](../domain/commute-model.md#the-one-tap-override).
Fixtures: `service/fixtures/picker/cases.json`. What the map asks for, and that
the rider's position never leaves the device:
[inventory.md](../privacy/inventory.md).

- **The list does everything.** The map is hidden from screen readers and the
  keyboard, and the list has every terminal the map has. With no map (no
  connection, no travel table) a line says so and the list stands alone; the web
  tries again when the connection is back. At the
  largest text in a low window there is no map, and the web loads nothing for it.
- **The dots** are at each terminal's gate in the travel table. Docks at the
  same spot, such as Tiburon's two, share one dot, whose card has a button for
  each.
- **The buttons on the map** are `Whole Bay`, and `Near me` to come back.
- **Apple's map** is MapKit. The web board and Android draw the
  [basemap](../platforms/web.md) in quieter colors, with street names only
  close in.
- Woodstock has two docks and a switch, so no picker. The watch has
  [its own](../platforms/apple.md#the-watchs-own-choice-swap-and-trip-picker).

## Steps

### List the terminals

`Near you` first, in [its own order](where-you-are.md#list-the-terminals-near-you),
then the rest by area: San Francisco, Alameda and Oakland, Marin, North Bay and
Richmond. Each terminal is listed once. One that no area names goes under
`Other terminals`, so a new terminal is never missing. `Ferry to` lists only
where the ferries from FROM go, without headings for the areas.

<!-- code -->
- Web: `pickerSections` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `list` in [TerminalPickerView.swift](../../apple/WhenBoat/Views/TerminalPickerView.swift); `sections` in [TerminalPicker.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPicker.swift)
- Android: `PickerList` in [RoutePicker.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RoutePicker.kt); `pickerSections` in [TerminalPicker.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalPicker.kt)
<!-- /code -->

### Say where the ferries go

Under a name on `Ferry from`: `Ferries to Oakland and Vallejo`. More than four
destinations are counted, `Ferries to 12 terminals`. A terminal with none says
nothing. Never minutes or a distance.

<!-- code -->
- Web: `pickerGoes` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `goes` in [TerminalPicker.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPicker.swift)
- Android: `pickerGoes` in [TerminalPicker.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalPicker.kt)
<!-- /code -->

### Open the map

`Ferry from` opens on the terminals under `Near you` and the rider, or on the
located terminal alone. Without either it shows the whole Bay. `Ferry to` opens
on FROM and everywhere its ferries go.

<!-- code -->
- Web: `pickerOpening` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `look` in [TerminalPickerView.swift](../../apple/WhenBoat/Views/TerminalPickerView.swift); `opening` in [TerminalPicker.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPicker.swift)
- Android: `MapPane` in [RoutePicker.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/RoutePicker.kt); `pickerOpening` in [TerminalPicker.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalPicker.kt)
<!-- /code -->

### Draw the ferries

A dashed line runs from a terminal to each place its ferries go: the selected
terminal's on `Ferry from`, FROM's on `Ferry to`. It bends around land. The
lines show which terminals are connected, not the boats' real tracks.

<!-- code -->
- Web: `pickerLane` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `ferries` in [TerminalMap.swift](../../apple/WhenBoat/Views/TerminalMap.swift); `lane` in [TerminalPickerLanes.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPickerLanes.swift)
- Android: `ferryLines` in [TerminalDots.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/TerminalDots.kt); `pickerLane` in [TerminalLanes.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalLanes.kt)
<!-- /code -->

### Join dots that are too close

Dots less than 24 points apart become one, in their middle, with the number of
terminals in it, until no two are closer than that.
A tap on it moves the map closer. On `Ferry to`, a terminal with no ferry from
FROM is gray. It never joins one that has a ferry, and gives way to it. A tap
on it says `No ferry here from San Francisco`. It stays gray, and the
terminal in use is the selected one.

<!-- code -->
- Web: `pickerGroups` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `groups` in [TerminalPicker.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPicker.swift)
- Android: `pickerGroups` in [TerminalPicker.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalPicker.kt)
<!-- /code -->

### Name the dots

Each name goes under its dot, or right, left or above, wherever it stays on
the map and covers no other dot or name, else it is left out. The selected
terminal is placed first, then FROM, then those near the rider. On Apple the
ones with more ferries come next, and names also keep off the button and the
map's credit. A joined dot
says both names, or its area when it stands for more than two, or its first
terminal's name when that is all that fits.

<!-- code -->
- Web: `pickerLabels`, `pickerDots` in [picker.ts](../../web/src/lib/engine/picker.ts)
- Apple: `drawn` in [TerminalMapLayout.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalMapLayout.swift); `labels` in [TerminalPicker.swift](../../apple/WhenBoatKit/Sources/WhenBoatKit/TerminalPicker.swift)
- Android: `drawnDots` in [TerminalMapLayout.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalMapLayout.kt); `pickerLabels` in [TerminalPicker.kt](../../android/core/src/main/kotlin/dev/whenboat/core/engine/TerminalPicker.kt)
<!-- /code -->
