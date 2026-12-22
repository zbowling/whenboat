"""The store screenshots' manifest, and the set assembled from it.

Every scene a run shoots is recorded, passing or not, in
<out>/manifest.jsonl: one JSON line with the run id, the commit the scene
was shot at (read at its shot, not once at the run's start), the app, the
display, the language, the set's story (its scenes, in order), the scene's
number in the story, the scene, the result of its checks in that same run
(`pass`, `fail` with the reason, or `gap`: a documented manual step, the
iPhone Lock Screen's) and, for a pass, the shot under <out>/runs/<run id>/
and, when it wasn't drawn the usual way, how (`source`: the Mac's menu-bar
window drawn by its `stand-in`), kept in set.tsv and printed at assemble.
The set (<out>/<app>/<display>/<language>/NN-<scene>.png) is then rebuilt
from the manifest alone: for each scene the latest entry decides, and only
a `pass` puts a picture in the set, so every picture in it passed its
checks in the run that took it. A later failed run takes the scene out of
the set (an older pass never fills in); `gap` writes NN-<scene>.GAP.txt
with the scene's documented manual step (GAPS: a gap for any other scene
is refused at `record`). A file put in a set folder by hand is removed.

A set is for upload only when it is whole and one run of one clean build.
`assemble` fails (exit 1, the reasons on stderr and in
<out>/NOT-FOR-UPLOAD.txt) when a set
- is missing a story scene, or its latest result for one is a failure (a
  documented gap is the only stand-in);
- has entries (its passes and gaps) from more than one run, except a
  scene whose manual step is its own run by design (SEPARATE_RUN: the Lock
  Screen's live run on the store afternoon), which must still be the same
  commit;
- has entries from more than one commit, or from a tree with local changes
  (`-dirty`) or no commit.
It still rebuilds every set, so the pictures can be looked at.
`--allow-mixed` (a test run) makes those a note and exit 0;
NOT-FOR-UPLOAD.txt is written all the same, and a clean assemble removes it.

Runs share <out> (the Lock Screen's live runs start together), so `record`
and `assemble` each hold <out>/.manifest.lock (flock) while they work.

  store-manifest.py record <out> run=… commit=… app=… display=… lang=… story=a,b,… nn=… scene=… result=pass|fail|gap [reason=…] [file=runs/…] [source=…]
  store-manifest.py assemble [--allow-mixed] <out>
                                       rebuild every set the manifest names; prints what's in each, and
                                       writes <out>/set.tsv (file, run, commit, source) for the record
  store-manifest.py selftest           the rules above on made-up manifests (exit 1 if one fails)
"""

import contextlib
import fcntl
import json
import os
import shutil
import sys

NOT_FOR_UPLOAD = "NOT-FOR-UPLOAD.txt"


@contextlib.contextmanager
def locked(out):
    """<out>/.manifest.lock, held for the block: one record or assemble at a time."""
    with open(os.path.join(out, ".manifest.lock"), "a", encoding="utf-8") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)

# The documented manual steps: the only scenes a `gap` may stand in for, with the text of
# their NN-<scene>.GAP.txt.
GAPS = {
    "lock-screen": (
        "No automatic lock-screen shot: the Lock Screen's clock can't be pinned in the simulator.\n"
        "Shoot it on the real clock on the store afternoon (STORE_LOCK_NOW=live), docs/release/ship-a-build.md section 7.\n"
    ),
}

# Scenes whose manual step is a run of its own by design (the Lock Screen's live run, started
# a few minutes before the store minute on the store afternoon): they may come from another run
# than the rest of their set, never from another commit.
SEPARATE_RUN = {"lock-screen"}


def record(out, fields):
    entry = dict(f.split("=", 1) for f in fields)
    for key in ("run", "commit", "app", "display", "lang", "story", "nn", "scene", "result"):
        if not entry.get(key):
            sys.exit(f"store-manifest: {key}= is required")
    if entry["result"] not in ("pass", "fail", "gap"):
        sys.exit(f"store-manifest: result {entry['result']}")
    if entry["result"] == "pass" and not os.path.isfile(os.path.join(out, entry.get("file", ""))):
        sys.exit(f"store-manifest: a pass needs its shot (file={entry.get('file')})")
    if entry["result"] == "gap" and entry["scene"] not in GAPS:
        sys.exit(f"store-manifest: {entry['scene']} has no documented manual step: it can't be a gap")
    # One short line, under the lock: parallel runs (the Lock Screen's) share the file.
    with locked(out), open(os.path.join(out, "manifest.jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def problems(sets):
    """Why the sets aren't each whole, one run and one clean build: a list of lines, empty
    when they are."""
    why = []
    for (app, display, lang), entries in sorted(sets.items()):
        name = f"{app}/{display}/{lang}"
        # The story: the latest entry's (every run records its set's whole story).
        latest = max(entries, key=lambda e: e["_seq"])
        story = [s for s in (latest.get("story") or "").split(",") if s]
        by_scene = {e["scene"]: e for e in entries}
        for scene in story:
            e = by_scene.get(scene)
            if e is None:
                why.append(f"{name} has no {scene} (a story scene never shot)")
            elif e["result"] == "fail":
                why.append(f"{name} has no {scene}: it failed ({e.get('reason', 'failed')}, run {e['run']})")
        if not story:
            # No story recorded (a manifest older than the field): every scene in it counts.
            for e in entries:
                if e["result"] == "fail":
                    why.append(f"{name} has no {e['scene']}: it failed ({e.get('reason', 'failed')}, run {e['run']})")
        placed = [e for e in entries if e["result"] in ("pass", "gap")]
        runs = sorted({e["run"] for e in placed if e["scene"] not in SEPARATE_RUN})
        if len(runs) > 1:
            scenes = ", ".join(f"{e['scene']} {e['run']}" for e in placed if e["scene"] not in SEPARATE_RUN)
            why.append(f"{name} mixes runs {' and '.join(runs)} ({scenes}): rerun the whole set in one run")
        commits = sorted({e.get("commit") or "unknown" for e in placed})
        if len(commits) > 1:
            scenes = ", ".join(f"{e['scene']} {e.get('commit') or 'unknown'}" for e in placed)
            why.append(f"{name} mixes commits {' and '.join(commits)} ({scenes})")
        for c in commits:
            if c.endswith("-dirty") or c == "unknown":
                why.append(f"{name} has shots from {c} (a tree with local changes, or no commit)")
    return why


def assemble(out, allow_mixed=False):
    with locked(out):
        return assemble_locked(out, allow_mixed)


def assemble_locked(out, allow_mixed):
    path = os.path.join(out, "manifest.jsonl")
    if not os.path.exists(path):
        return 0
    latest = {}
    with open(path, encoding="utf-8") as f:
        for seq, line in enumerate(f):
            if line.strip():
                e = json.loads(line)
                e["_seq"] = seq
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
                rows.append((f"{app}/{display}/{lang}/{base}.png", e["run"], e.get("commit", ""), e.get("source", "")))
                if e.get("source"):
                    print(f"   {app}/{display}/{lang}: {base} drawn by its {e['source']}")
            elif e["result"] == "gap":
                with open(os.path.join(dest, base + ".GAP.txt"), "w", encoding="utf-8") as f:
                    f.write(GAPS[e["scene"]])
                rows.append((f"{app}/{display}/{lang}/{base}.GAP.txt", e["run"], e.get("commit", ""), ""))
            else:
                print(f"   {app}/{display}/{lang}: {base} not in the set ({e.get('reason', 'failed')}, run {e['run']})")
        shots = sum(1 for e in entries if e["result"] == "pass")
        print(f"   {app}/{display}/{lang}: {shots} of {len(entries)} scenes in the set")
    with open(os.path.join(out, "set.tsv"), "w", encoding="utf-8") as f:
        f.write("file\trun\tcommit\tsource\n")
        for r in rows:
            f.write("\t".join(r) + "\n")
    marker = os.path.join(out, NOT_FOR_UPLOAD)
    why = problems(sets)
    if not why:
        if os.path.exists(marker):
            os.remove(marker)
        return 0
    with open(marker, "w", encoding="utf-8") as f:
        f.write("Not for upload: every set must be whole, one run, one clean commit (store-manifest.py).\n")
        f.write("".join(f"- {w}\n" for w in why))
    print(f"store-manifest: NOT FOR UPLOAD ({NOT_FOR_UPLOAD}):", file=sys.stderr)
    for w in why:
        print(f"   {w}", file=sys.stderr)
    if allow_mixed:
        print("store-manifest: --allow-mixed: a test run, exit 0", file=sys.stderr)
        return 0
    print(
        "store-manifest: rerun those sets whole, in one run, from one committed, clean tree into this <out>, "
        "or pass --allow-mixed (STORE_ALLOW_MIXED=1 to the scripts) for a test run",
        file=sys.stderr,
    )
    return 1


def selftest():
    """The assemble rules on made-up manifests; the first failure, or None."""
    import contextlib as _c
    import io
    import tempfile

    story = "answer,reminder,lock-screen"

    def case(entries, allow_mixed=False):
        out = tempfile.mkdtemp()
        os.makedirs(os.path.join(out, "runs"))
        with open(os.path.join(out, "runs", "shot.png"), "wb") as f:
            f.write(b"png")
        for e in entries:
            base = dict(run="r1", commit="abc", app="whenboat", display="phone", lang="en", story=story, nn="01")
            base.update(e)
            if base["result"] == "pass":
                base.setdefault("file", "runs/shot.png")
            record(out, [f"{k}={v}" for k, v in base.items()])
        with _c.redirect_stdout(io.StringIO()), _c.redirect_stderr(io.StringIO()):
            rc = assemble(out, allow_mixed)
        marked = os.path.exists(os.path.join(out, NOT_FOR_UPLOAD))
        with open(os.path.join(out, "set.tsv"), encoding="utf-8") as f:
            case.tsv = f.read()
        shutil.rmtree(out)
        return rc, marked

    whole = [dict(scene="answer", result="pass"), dict(scene="reminder", result="pass"), dict(scene="lock-screen", result="gap")]
    if case(whole) != (0, False):
        return "a whole set of one run and one clean commit isn't for upload"
    if case(whole[:2]) != (1, True):
        return "a set missing a story scene is for upload"
    if case(whole + [dict(scene="reminder", result="fail", reason="cut")]) != (1, True):
        return "a set whose story scene last failed is for upload"
    if case(whole[:2] + [dict(scene="lock-screen", result="pass", run="r2")]) != (0, False):
        return "the Lock Screen's own live run makes its set not for upload"
    if case(whole[:2] + [dict(scene="lock-screen", result="pass", run="r2", commit="def")]) != (1, True):
        return "a Lock Screen live run of another commit is for upload"
    if case(whole + [dict(scene="reminder", result="pass", run="r2")]) != (1, True):
        return "a set from two runs of one commit is for upload"
    if case(whole + [dict(scene="answer", result="pass", commit="abc-dirty")]) != (1, True):
        return "a set with a shot from a dirty tree is for upload"
    if case(whole + [dict(scene="bike", nn="04", result="fail", reason="cut")]) != (0, False):
        return "a failed scene outside the story makes its set not for upload"
    if case(whole[:1] + [dict(scene="reminder", result="pass", source="stand-in")] + whole[2:]) != (0, False) or (
        "01-reminder.png\tr1\tabc\tstand-in" not in case.tsv
    ):
        return "a shot drawn by a stand-in isn't said so in set.tsv"
    if case(whole[:2], allow_mixed=True) != (0, True):
        return "--allow-mixed doesn't make an incomplete set a note (exit 0, marker written)"
    try:
        with _c.redirect_stderr(io.StringIO()):
            case([dict(scene="answer", result="gap")])
        return "a gap for a scene with no documented manual step is recorded"
    except SystemExit:
        pass
    return None


def main(a):
    if a[:1] == ["selftest"]:
        why = selftest()
        if why:
            sys.exit(f"store-manifest.py selftest: {why}")
        print("store-manifest.py selftest: ok")
    elif len(a) >= 2 and a[0] == "record":
        record(a[1], a[2:])
    elif a[:1] == ["assemble"] and len(a) in (2, 3) and (len(a) == 2 or a[1] == "--allow-mixed"):
        sys.exit(assemble(a[-1], allow_mixed=len(a) == 3))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
