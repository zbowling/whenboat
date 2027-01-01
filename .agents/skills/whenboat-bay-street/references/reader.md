# Read ordinary homes from street photos

Each sheet has 8 photos, two across and four down. Over each photo, colored bars show which part of the picture each building on our map should
fill, with its OpenStreetMap number. The camera's place is a few metres off sometimes, so a bar can sit up to half a house to one side.

For every bar decide which house it belongs to: go by order from left to right, by gaps between houses and by their widths. If you can't tell, or a car or tree hides the front,
leave that building out. A wrong answer is worse than none.

Answer with one line of JSON for each building you can read, and nothing else:
{"way":465000000,"style":"...","floors":1,"garage":"none|left|right|middle|?","door":"left|right|middle|?","bay":"none|left|right|both|?","walls":"#rrggbb","trim":"#rrggbb","sure":0.0}

- style: italianate (flat top, tall narrow windows, brackets), stick (square bay, strips of wood), queenanne (gable, shingles, round or slanted bay), edwardian (plain cornice, rounded bays),
  stucco (1920s to 40s, smooth walls, tile edge, arched or large window), bungalow (low wide roof, porch on posts), modern (after 1950, plain, apartments), shop.
- floors: full floors above ground, with a raised basement not counted.
- left and right as you see the front from the street.
- walls: the color of the paint in the sun, not in shade.
- sure: from 0 to 1.
