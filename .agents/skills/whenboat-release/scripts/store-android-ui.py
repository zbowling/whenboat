"""UI steps for store-screenshots-android.sh, language-independent.

A step names a string resource (`action_remind`), never English text: the
text to look for is read from the app's own strings.xml for the run's
language (the flavor's folder first, then main, then the English base), so
the same steps drive every language.

  store-android-ui.py text <repo> <flavor> <lang> <name>     print the string
  store-android-ui.py find <ui.xml> <text> [desc|text|any]   print "x y" of the first match
  store-android-ui.py has <ui.xml> <text>                    exit 0 if any node shows it
  store-android-ui.py bounds <ui.xml> <text>                 print "x0 y0 x1 y1" of the first node that shows it
  store-android-ui.py contains <ui.xml> <text>               exit 0 if any node's text or description contains it
  store-android-ui.py engine <repo> <lang> <key>             print an engine catalog string (the mode row's
                                                             segment names: gettingThere.bike.label)
  store-android-ui.py dump <ui.xml>                          bounds and text of every node
  store-android-ui.py confirm <ui.xml> <app package>         "x y" of a system dialog's positive
                                                             button (the last labelled one), any language
  store-android-ui.py edges <ui.xml> <package> <top> <bottom> [<required text> <required bottom>]
                                                             exit 0 when nothing of the app's is cut at
                                                             an edge, else 1 and the first cut, as
                                                             "<top|bottom|required> <y> <up> <down> <text>"
                                                             (px to move the content up, or down, to mend
                                                             it; 0 when unknown)
  store-android-ui.py shift <before.xml> <after.xml>          how far the content moved up (px), the median
                                                             over the labelled nodes in both

Edges. A node that crosses its scrolling container's edge (a sheet's list,
the main screen) shows in a UI dump either whole, straddling the edge, or
clipped to it, ending exactly on the edge and shorter than its siblings (the
same class, left edge and width: a timetable row's). Either is cut there. And no labelled node of the app may
straddle `top` (the status bar's bottom: or sit above it, under the status
bar) or `bottom`. `required`: a node (a string's text) that must show whole
and end above <required bottom> (the gesture bar); "required" with y -1 when
it isn't on screen yet.
"""

import os
import re
import sys
import xml.etree.ElementTree as ET

# The res qualifier of each store language (docs/localization.md).
FOLDERS = {
    "en": [],
    "es": ["values-es"],
    "zh-Hant": ["values-b+zh+Hant", "values-zh-rTW"],
    "zh-Hans": ["values-zh", "values-zh-rCN"],
    "vi": ["values-vi"],
    "tl": ["values-tl", "values-fil"],
}


def unescape(s):
    s = s.strip()
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        s = s[1:-1]
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m.group(1), m.group(1)), s)


def lookup(res_dir, name):
    path = os.path.join(res_dir, "strings.xml")
    if not os.path.exists(path):
        return None
    for el in ET.parse(path).getroot().iter("string"):
        if el.get("name") == name:
            return unescape("".join(el.itertext()))
    return None


def text(repo, flavor, lang, name):
    src = os.path.join(repo, "android", "app", "src")
    for folder in FOLDERS[lang] + ["values"]:
        for set_ in (flavor, "main"):
            found = lookup(os.path.join(src, set_, "res", folder), name)
            if found is not None:
                return found
    sys.exit(f"no string {name}")


def nodes(ui):
    for n in ET.parse(ui).iter("node"):
        b = [int(v) for v in re.findall(r"\d+", n.get("bounds") or "")]
        if len(b) == 4:
            yield n, b


def find(ui, wanted, where="any", box=False):
    wanted = wanted.strip()
    # Exact first, then a node that starts with it (a row's text plus its supporting line).
    for exact in (True, False):
        for n, b in nodes(ui):
            fields = []
            if where in ("any", "text"):
                fields.append(n.get("text") or "")
            if where in ("any", "desc"):
                fields.append(n.get("content-desc") or "")
            for f in fields:
                f = f.strip()
                if (f == wanted) if exact else (f.startswith(wanted) and f):
                    return tuple(b) if box else ((b[0] + b[2]) // 2, (b[1] + b[3]) // 2)
    return None


def spaced(s):
    """No-break and narrow no-break spaces (Android keeps `10:10 AM` on one line) as plain spaces."""
    return (s or "").replace("\u00a0", " ").replace("\u202f", " ")


def contains(ui, wanted):
    wanted = spaced(wanted).strip()
    return any(wanted in spaced(n.get("text")) or wanted in spaced(n.get("content-desc")) for n, _ in nodes(ui))


def engine(repo, lang, key):
    import json

    with open(os.path.join(repo, "service", "fixtures", "strings", f"{lang}.json"), encoding="utf-8") as f:
        return json.load(f)["strings"][key]


def confirm(ui, app):
    best = None
    for n, b in nodes(ui):
        if n.get("package") == app or n.get("clickable") != "true":
            continue
        label = (n.get("text") or "").strip() or "".join((c.get("text") or "") for c in n.iter("node")).strip()
        if label and (best is None or (b[3], b[2]) > (best[3], best[2])):
            best = b
    return ((best[0] + best[2]) // 2, (best[1] + best[3]) // 2) if best else None


def label(n):
    return ((n.get("text") or "").strip() or (n.get("content-desc") or "").strip())


def edges(ui, package, top, bottom, required=None, required_bottom=None):
    """The first cut at an edge, as (kind, y, up, down, text), or None: how far to move the
    content up, or down, to mend it (hide or show the node whole), 0 when unknown (a node
    clipped to its container's edge whose whole height no sibling tells: the same class,
    left edge and width, as a timetable row's)."""
    all_nodes = [(n, b) for n, b in nodes(ui) if n.get("package") == package]
    scrollers = [b for n, b in all_nodes if n.get("scrollable") == "true" and b[3] > b[1]]
    if required:
        hit = find(ui, required, box=True)
        if not hit:
            return ("required", -1, 0, 0, required)
        if hit[3] > required_bottom:
            return ("required", hit[3], hit[3] - required_bottom + 8, 0, required)

    def whole_height(n, b):
        """The tallest sibling's height: same class, left edge and width."""
        hs = [
            o[3] - o[1]
            for m, o in all_nodes
            if m is not n and m.get("class") == n.get("class") and abs(o[0] - b[0]) <= 2 and abs(o[2] - b[2]) <= 2
        ]
        return max(hs) if hs else None

    for n, b in all_nodes:
        text = label(n)
        if not text or b[3] <= b[1] or n.get("scrollable") == "true":
            continue
        h = b[3] - b[1]
        full = whole_height(n, b)
        clipped = full is None or h < full - 2
        # Cut by the container that scrolls it. Compose reports a node that
        # crosses the container's edge either whole (then it straddles the edge)
        # or clipped to it (then it ends on the edge, shorter than its siblings).
        for c in scrollers:
            if not (c[0] <= b[0] and b[2] <= c[2]) or b[3] <= c[1] or b[1] >= c[3]:
                continue
            if b[1] < c[1] - 1 and b[3] > c[1] + 1:
                return ("top", b[1], b[3] - c[1], c[1] - b[1], text)
            if b[1] < c[3] - 1 and b[3] > c[3] + 1:
                return ("bottom", b[3], b[3] - c[3], c[3] - b[1], text)
            if abs(b[1] - c[1]) <= 1 and clipped:
                return ("top", b[1], h, (full - h) if full else 0, text)
            if abs(b[3] - c[3]) <= 1 and clipped:
                return ("bottom", b[3], (full - h) if full else 0, h, text)
        if b[1] < top < b[3]:
            return ("top", b[1], b[3] - top, top - b[1], text)
        if b[1] < bottom < b[3]:
            return ("bottom", b[3], b[3] - bottom, bottom - b[1], text)
    return None


def main(a):
    if a[0] == "text":
        print(text(a[1], a[2], a[3], a[4]))
    elif a[0] == "find":
        hit = find(a[1], a[2], a[3] if len(a) > 3 else "any")
        if not hit:
            sys.exit(1)
        print(*hit)
    elif a[0] == "bounds":
        hit = find(a[1], a[2], box=True)
        if not hit:
            sys.exit(1)
        print(*hit)
    elif a[0] == "has":
        sys.exit(0 if find(a[1], a[2]) else 1)
    elif a[0] == "contains":
        sys.exit(0 if contains(a[1], a[2]) else 1)
    elif a[0] == "engine":
        print(engine(a[1], a[2], a[3]))
    elif a[0] == "confirm":
        hit = confirm(a[1], a[2])
        if not hit:
            sys.exit(1)
        print(*hit)
    elif a[0] == "edges":
        req = a[5] if len(a) > 6 and a[5] else None
        cut = edges(a[1], a[2], int(a[3]), int(a[4]), req, int(a[6]) if req else None)
        if cut:
            print(cut[0], cut[1], cut[2], cut[3], spaced(cut[4]).replace("\n", " ")[:60])
            sys.exit(1)
    elif a[0] == "shift":
        before = {label(n): b[1] for n, b in nodes(a[1]) if label(n)}
        moves = sorted(before[label(n)] - b[1] for n, b in nodes(a[2]) if label(n) in before)
        print(moves[len(moves) // 2] if moves else 0)
    elif a[0] == "dump":
        for n, b in nodes(a[1]):
            s = (n.get("text") or "") + (" [" + n.get("content-desc") + "]" if n.get("content-desc") else "")
            if s.strip():
                print(b, s)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
