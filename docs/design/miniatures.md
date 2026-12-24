# WhenBoat miniatures

Make the ferry recognizable from across the room. Give it just enough
detail that leaning in rewards a second look. On the clock, the first
thing a rider sees should still be the time.

![A low-relief Bay beside a white catamaran with a swept blue hull and the yellow, open-sided Woodstock shuttle](studies/bay/preview.png)

*Blender study.* The two boats on the right show the same models enlarged.
The discs are display stands for this illustration. The map uses a snapshot
of [WhenBoat positions](https://api.whenboat.com/v1/regions/sfbay/vessels)
from San Francisco Bay Ferry via Swiftly. Shoreline © [OpenStreetMap
contributors](https://www.openstreetmap.org/copyright).

[Machine-readable colors, camera, lighting and sizes](studies/bay/art-direction.json)
· [Blender geometry](studies/bay/models.py) · [Quest study](studies/bay/README.md)

## Draw the boat first

Start with the silhouette in one color. A Bay ferry has twin fine bows,
a long low cabin, a shorter upper deck and a small raised wheelhouse.
Step the roofs back so the decks read even without windows. Woodstock
is a yellow rectangle with daylight through it. Keep the broad shallow
canopy, thin posts, dark pontoons and black vertical fenders. Preserve
that open gap before adding any rails.

1. Block in three values. Use a dark waterline, a light cabin and a
   continuous band of dark glass. Leave the glazing opaque. Use a few
   evenly spaced mullions to suggest a whole row of windows.
2. Pick one identifying detail. On the fast ferry, sweep a wedge of blue
   up to the bow. On the shuttle, let the yellow roof overhang the posts.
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
widening the shuttle channel. Keep the coastline and coordinates on the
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
| Hull, glass, fenders | `#102C48`, `#19455E`, `#152638` | Anchor the hull and cut through the bright cabin |
| Deck and metal | `#F5FBFC`, `#A1BBCB` | Separate roof planes from railings |
| Woodstock | `#FFBC14`, `#FFCF49` | Yellow side and brighter roof |
| Fleet livery | `#133DBA`, `#00BAD6`, `#82CB38` | Thin rising bands on large models only |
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
