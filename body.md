On a phone, twisting two fingers on the web's 3D map did nothing, or turned it partway and then back the other way. The controls turned the map by how far the middle of the fingers slid, and ignored the twist.

Two fingers now work as they do in the apps:

- a twist turns the map with the fingers, around the place between them
- a pinch zooms, and the map moves along with the fingers
- up or down together tilts, if the fingers do that first

While the camera follows a boat, these go around the boat and don't let go of it.

![The same twist of 70 degrees, before and after](https://raw.githubusercontent.com/zbowling/whenboat/pr-shots/map-two-fingers/twist.jpg)

Checked: all web unit tests, lint and types, and the 31 browser tests for Live boats and the map page, with new ones that send touches. Tried on an emulated Android phone, not on a real one.
