"""The store screenshots' manifest, and the set assembled from it.

Every scene a run shoots is recorded, passing or not, in
<out>/manifest.jsonl: one JSON line with the run id, the commit, the app,
the display, the language, the scene's number in the story, the scene, the
result of its checks in that same run (`pass`, `fail` with the reason, or
`gap`: the iPhone Lock Screen's manual step) and, for a pass, the shot under
<out>/runs/<run id>/. The set (<out>/<app>/<display>/<language>/NN-<scene>.png)
is then rebuilt from the manifest alone: for each scene the latest entry
decides, and only a `pass` puts a picture in the set, so every picture in it
passed its checks in the run that took it. A later failed run takes the
scene out of the set (an older pass never fills in); `gap` writes
NN-<scene>.GAP.txt. A file put in a set folder by hand is removed.

  store-manifest.py record <out> run=… commit=… app=… display=… lang=… nn=… scene=… result=pass|fail|gap [reason=…] [file=runs/…]
  store-manifest.py assemble <out>     rebuild every set the manifest names; prints what's in each, and
                                       writes <out>/set.tsv (file, run, commit) for the record
"""

import json
import os
import shutil
import sys

GAP_TEXT = (
    "No automatic lock-screen shot: the Lock Screen's clock can't be pinned in the simulator.\n"
    "Shoot it on the real clock on the store morning (STORE_LOCK_NOW=live), docs/release/ship-a-build.md section 7.\n"
)


def record(out, fields):
    entry = dict(f.split("=", 1) for f in fields)
    for key in ("run", "app", "display", "lang", "nn", "scene", "result"):
        if not entry.get(key):
            sys.exit(f"store-manifest: {key}= is required")
    if entry["result"] not in ("pass", "fail", "gap"):
        sys.exit(f"store-manifest: result {entry['result']}")
    if entry["result"] == "pass" and not os.path.isfile(os.path.join(out, entry.get("file", ""))):
        sys.exit(f"store-manifest: a pass needs its shot (file={entry.get('file')})")
    # One short line, appended at once: parallel runs (the Lock Screen's) share the file.
    with open(os.path.join(out, "manifest.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def assemble(out):
    path = os.path.join(out, "manifest.jsonl")
    if not os.path.exists(path):
        return
    latest = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                e = json.loads(line)
                latest[(e["app"], e["display"], e["lang"], e["scene"])] = e
    sets = {}
    for (app, display, lang, _), e in latest.items():
        sets.setdefault((app, display, lang), []).append(e)
    rows = []
    for (app, display, lang), entries in sorted(sets.items()):
        dest = os.path.join(out, app, display, lang)
        os.makedirs(dest, exist_ok=True)
        for name in os.listdir(dest):
            if name.endswith(".png") or name.endswith(".GAP.txt"):
                os.remove(os.path.join(dest, name))
        for e in sorted(entries, key=lambda e: (int(e["nn"]), e["scene"])):
            base = f"{int(e['nn']):02d}-{e['scene']}"
            if e["result"] == "pass":
                shutil.copyfile(os.path.join(out, e["file"]), os.path.join(dest, base + ".png"))
                rows.append((f"{app}/{display}/{lang}/{base}.png", e["run"], e.get("commit", "")))
            elif e["result"] == "gap":
                with open(os.path.join(dest, base + ".GAP.txt"), "w", encoding="utf-8") as f:
                    f.write(GAP_TEXT)
                rows.append((f"{app}/{display}/{lang}/{base}.GAP.txt", e["run"], e.get("commit", "")))
            else:
                print(f"   {app}/{display}/{lang}: {base} not in the set ({e.get('reason', 'failed')}, run {e['run']})")
        shots = sum(1 for e in entries if e["result"] == "pass")
        print(f"   {app}/{display}/{lang}: {shots} of {len(entries)} scenes in the set")
    with open(os.path.join(out, "set.tsv"), "w", encoding="utf-8") as f:
        f.write("file\trun\tcommit\n")
        for r in rows:
            f.write("\t".join(r) + "\n")


def main(a):
    if len(a) >= 2 and a[0] == "record":
        record(a[1], a[2:])
    elif len(a) == 2 and a[0] == "assemble":
        assemble(a[1])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
