# The Mac app's own parts

The menu-bar icon and its popover, the Dock setting, and what tells the app that a Mac window can be seen.

The main window and the sheets are the shared [Views](../Views/AGENTS.md). The
self-updating DMG build adds only `apple/WhenBoatDirect/`
([mac-direct.md](../../../docs/release/mac-direct.md)).

Start with [MenuBar.swift](MenuBar.swift). Looks and defaults:
[design/surfaces.md](../../../docs/design/surfaces.md#mac-menu-bar).

## The popover

- It keeps what it opens. A sheet shows in place of its clock
  (`PopoverSheetContent`).
- Views that open or close a sheet use `ShowSheet` and `CloseSheet`
  ([SceneSupport.swift](../App/SceneSupport.swift)), never `model.presentedSheet`
  or `dismiss` directly.
- Settings opens alone (`MenuBarPopover.openSettingsAlone`).
- Its answer never has advisories, parking, passenger counts, the journey line,
  directions or the mode row around it. The menu-bar label has none of them either.
- The full timetable it opens leaves out the advisory banner
  (`TimetableView(showsAdvisory: false)`), and shows parking and passenger counts
  on its rows when the app has them.

## When a window shows

`WindowVisibility` reads the window's own occlusion and close. It says when the
main window or the popover shows the answer, which is when realtime is polled. The
app-wide scene phase can't tell on the Mac.

## No location

Location never runs on the Mac, so there is no estimate from where the rider is. The
mode row shows only beside a saved place, in the main window (`PlaceModeRow`).
Directions open Apple Maps, and never ask which app.

<!-- files -->

Up: [apple/WhenBoat](../AGENTS.md)

## Files, by the doc they follow

### [Surfaces beyond the main screen](../../../docs/design/surfaces.md)

- [MacActivation.swift](MacActivation.swift): WhenBoat on the Mac is a menu-bar app (LSUIElement) unless the rider turns on "Show in Dock", which makes it a regular app with a Dock icon and window
- [MenuBar.swift](MenuBar.swift): The Mac's menu-bar icon with its short time, and the popover it opens

### [Apple: iPhone, iPad, Mac, widgets and watch](../../../docs/platforms/apple.md)

- [WindowVisibility.swift](WindowVisibility.swift): Reports whether the window holding this view shows it to the rider: on screen and not fully covered, minimized or hidden with the app

### [Ship a build](../../../docs/release/ship-a-build.md)

- [StoreShot.swift](StoreShot.swift): Draws the Mac's store screenshots, in debug builds only

### [Surface map: every place WhenBoat shows or speaks an answer](../../../docs/surfaces.md)

- [MenuBarContextMenu.swift](MenuBarContextMenu.swift): Right-click (or Control-click) on the menu-bar icon shows a short menu, as Mac menu-bar apps do, instead of the popover: Open WhenBoat, Settings…, Quit…

<!-- /files -->
