Close in on the web's 3D map, turning or tilting swung the view away to another part of the Bay, and houses lost their shadows.

**Orbit.** The controls turned around a point that every pan and every zoom to the pointer leaves above or below the ground. A turn now goes around the building or ground under the pointer, or between two fingers, and that point stays in place on the screen. Shift + arrow keys turn around the middle of the view. A followed boat is still the middle.

![Turning around Salesforce Tower, before and after](https://raw.githubusercontent.com/zbowling/whenboat/pr-shots/map-orbit/orbit-before-after.jpg)

**Shadows.** The allowance for error in the shadow map was a share of the sun's whole depth, so close in it was taller than a house. It now shrinks with the view, and follows the slope of the ground so that hills get no stripes. There is no extra drawing pass.

![Homes in Alameda, before and after](https://raw.githubusercontent.com/zbowling/whenboat/pr-shots/map-orbit/shadows-before-after.jpg)

Checked: all web unit tests, lint and types, and the 46 browser tests for Live boats, following a boat, sharing and the map page. A software-drawn frame took 284 ms against 275 to 280 before. Not tried on a real phone or in Safari.
