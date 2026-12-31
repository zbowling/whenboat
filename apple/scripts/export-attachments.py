"""Names the screenshots `xcresulttool export attachments` wrote to a folder after their attachments.

    python3 -I scripts/export-attachments.py <folder>

The export gives each file a made-up name and lists the attachments in manifest.json, as
`<name>_0_<id>.png`. A folder with no manifest (a run with no result bundle) is left alone.
"""

import json
import os
import sys

folder = sys.argv[1]
manifest = os.path.join(folder, "manifest.json")
if not os.path.exists(manifest):
    sys.exit()
with open(manifest) as f:
    tests = json.load(f)
for test in tests:
    for a in test.get("attachments", []):
        src = os.path.join(folder, a["exportedFileName"])
        name = a.get("suggestedHumanReadableName", a["exportedFileName"]).split("_0_")[0]
        if os.path.exists(src) and name:
            os.replace(src, os.path.join(folder, name + os.path.splitext(src)[1]))
