# WhenBoat miniatures

Make the ferry recognizable from across the room. Give it just enough
detail that leaning in rewards a second look. On the clock, the first
thing a rider sees should still be the time.

![The fleet's eight models: seven white catamarans with green and blue sweeping up to blue bows, and the yellow Woodstock shuttle](studies/bay/fleet.png)

*Blender renders.* Left to right: Gemini, Hydrus, Pyxis and Dorado, then
Intintoli, Peralta, Bay Breeze and Woodstock. Each is drawn at the same
length.

[Machine-readable colors, camera, lighting and sizes](studies/bay/art-direction.json)
· [the boats](studies/bay/boats.py)
· [the Bay](studies/bay/models.py) · [Quest study](studies/bay/README.md)

## Draw the boat first

Start with the silhouette in one color. A Bay ferry has two hulls under
one square bow, two passenger decks and a small raised wheelhouse. On most
of the fleet the roof slopes in one piece from the wheelhouse down to the
foredeck. The aft decks are open, with a floor and a rail. Each class has
its own shape: Gemini's blue fins, Hydrus's hooded stacks, Dorado's low
open upper deck (enclosed on Karl and Zalophus), Peralta's flat foredeck. Woodstock is a yellow box on
black pontoons: closed aft, open rails forward, a flat bow deck and the
helm in the middle, under a shallow curved roof.

1. Block in three values. Use a dark waterline, a light cabin and a
   continuous band of dark glass. Leave the glazing opaque. Use a few
   evenly spaced mullions to suggest a whole row of windows.
2. Pick one identifying detail. On a ferry, sweep green, light blue
   and dark blue up to the bow. On the shuttle, let the yellow roof overhang the posts.
   Keep names, logos and fine print off the model.
3. Let the top, near side and bow catch different amounts of light. Keep
   the faces broad and matte. Use a soft contact shadow where the hull
   meets the water. Skip outlines around every panel, glossy reflections,
   foam particles and black drop shadows.
4. Check the result at actual size, in grayscale and in silhouette. If
   the roof disappears, thicken it. If the windows sparkle, merge them.
   If the time is harder to read, reduce the boat.

## Draw the Bay like a park map

Keep each boat at its reported position. In 3D, give the boats room by
widening the estuary where the ferries turn. Keep the coastline and coordinates on the
2D map exact.

Use the red towers of the Golden Gate, the Ferry Building clock and the
port cranes to help riders find their side of the Bay. Follow the ridges from
Marin to the East Bay. Keep the relief low and the working waterfront
flat. Use mapped footprints along the streets. Give the ferry landings,
the tube entrances and the bridges room to stand out.
Check a phone view with Woodstock selected. The boat and its two stops
should be easy to pick out before the buildings.

## Light and color

Use a near-side view with a little bow visible, looking down about 36°.
The reference uses an orthographic camera, one large soft light above
the front left and cool sky fill. Keep that light direction across a set.
On the track, mirror the geometry for direction and keep the light fixed.

| Part | Base color before lighting | Use |
|---|---|---|
| Waterline, glass, fenders | `#152638`, `#19394E`, `#2A3A48` | Anchor the hull and cut through the bright cabin |
| Deck and metal | `#F5FBFC`, `#A1BBCB` | Separate roof planes from railings |
| Woodstock | `#FBAE17`, `#FFCB4D` | Yellow side and brighter roof |
| Fleet livery | `#133DBA`, `#0F8FDC`, `#5FBE35` | Bands that rise to a blue bow |
| Water, land, shore | `#2E9FCE`, `#ACD8BB`, `#EFF3D9` | Quiet, flat areas with a narrow raised edge |
| Golden Gate Bridge | `#D8492D` | A small landmark on the Bay model |

These are illustration colors. For text, controls and status, use the
[platform tokens](tokens.md) and [Woodstock roles](woodstock.md). Keep
the Sky panel, Helvetica family, one wave and one playful detail. Keep
the existing high-contrast variant. Avoid using the map as a backdrop
for any text.

## Live boats in 2D

![Woodstock](../../web/brand/fleet/woodstock.png)
![Dorado](../../web/brand/fleet/dorado.png)
![Gemini](../../web/brand/fleet/gemini.png)

Each list row uses a transparent portrait at 64 × 42. The status dot
moves beside the boat name. The text still carries the sailing and speed.
The image is decorative and has no spoken label. At accessibility text
sizes on Apple, Android font scales of 1.5 and up, or web widths up to
22 rem, the list gives the space back to the text.

The [picked boat](components.md#boat-on-the-water) shows at 150 wide from the
same file, which is 480 × 312.

The portraits use a lower camera than the tabletop to show the stripes
and open sides. To regenerate them, rebuild the [models](studies/bay/README.md)
and run these commands from the repository root.

```sh
blender -b --factory-startup --python-exit-code 1 -P web/brand/fleet/portraits.py -- \
  web/brand/bay web/brand/fleet
make assets
```

The source PNGs are [in web/brand/fleet](../../web/brand/fleet/).
The three clients use the [same class list](studies/bay/README.md).
Unknown names get the generic ferry. The map keeps its bearing arrows.
A portrait always faces right, regardless of the vessel's direction.

## Carry it across surfaces (recommended study)

Use the **drawn width of the boat** in points, dp or CSS pixels. These
cutoffs are starting points for comparing studies at actual size.

| Width | Detail to keep | Example |
|---|---|---|
| 96 and up | Three-quarter view, separate decks, wheelhouse, a few posts and one mast | Live boat detail, large illustration, Quest |
| 40–95 | Side view, grouped windows, one tapered band, two or three fenders | Phone, tablet, Mac and web answer track |
| 20–39 | Hull, cabin, one window cut and a broad roof. Use the theme edge color against the panel. | Compact widget or watch |
| Below 20 | Existing monochrome silhouette | Menu bar, complications and status icons |

Start with the same answer in light and dark on a narrow phone. Compare
the current boat and the miniature in the **same slot**, keeping the
headline, wave, buoy, timestamps and touch targets fixed. Check two
sailings close together, the last boat, stale data, large text and
reduced motion. Hide decorative detail before shrinking text. A boat on
the clock always keeps its time position. Only Live boats shows GPS fixes.

On a widget or a watch, use a still drawing. On the phone, reuse the
existing [motion settings](motion-accessibility.md). A static render or
a few vector shapes can carry the look without a 3D runtime. Keep app
icons and the wordmark in the [brand source](../../web/brand/).

This study leaves the [v3 design](README.md) in force. A first comparison
can change just the illustration, with identical engine output and no
changes to layout, reminders or navigation.

<!-- files -->

## Code that follows this page

- **Android:** [Fleet.kt](../../android/app/src/main/kotlin/dev/whenboat/app/ui/Fleet.kt)

<!-- /files -->
