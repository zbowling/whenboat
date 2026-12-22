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
  store-android-ui.py id <ui.xml> <name> [index] [text]      print "x y" of the index-th node (0) whose
                                                             resource-id is <package>:id/<name> (and
                                                             text is <text>): the launcher's widget
                                                             picker, any language (idbox: "x0 y0 x1 y1")
  store-android-ui.py engine <repo> <lang> <key>             print an engine catalog string (the mode row's
                                                             segment names: gettingThere.bike.label)
  store-android-ui.py dump <ui.xml>                          bounds and text of every node
  store-android-ui.py shade <dumpsys.txt> <package>          the package's posted notifications (`dumpsys
                                                             notification --noredact`) as a dump of nodes,
                                                             one per title, text and subtext
  store-android-ui.py widgettop <ui.xml> <text>...           the top (px) of the home-screen widget that shows
                                                             any of the <text>s, case ignored (a check's
                                                             alternatives: Spanish `inicio de viaje a` starts its
                                                             line capitalized): its outermost ancestor shorter
                                                             than 1200 px (exit 1 if no node shows one)
  store-android-ui.py confirm <ui.xml> <app package>         "x y" of a system dialog's positive
                                                             button (the last labelled one), any language
  store-android-ui.py edges <ui.xml> <package> <top> <bottom> [<required text> <required bottom>]
                                                             exit 0 when nothing of the app's is cut at
                                                             an edge, else 1 and the first cut, as
                                                             "<top|bottom|required> <y> <up> <down> <text>"
                                                             (px to move the content up, or down, to mend
                                                             it; 0 when unknown)
  store-android-ui.py solve <ui.xml> <package> <top> <bottom> px to move a list's content up (negative:
                                                             down) to the nearest place where no row
                                                             is cut, from this dump alone; exit 1 if
                                                             none within what it shows
  store-android-ui.py shift <before.xml> <after.xml>          how far the content moved up (px), the median
                                                             over the labelled nodes in both
  store-android-ui.py selftest                               the edge rules on recorded cases (exit 1 if
                                                             one fails); the script runs it before a run

Edges. A node that crosses its scrolling container's edge (a sheet's list,
the main screen) shows in a UI dump either whole, straddling the edge, or
clipped to it, ending exactly on the edge and shorter than its siblings (the
same class, left edge and width: a timetable row's). Either is cut there. A
pinned (sticky) header at a container's top, a node another labelled node
overlaps there (a list's items never overlap, except a sticky header over
the rows passing under it), is that container's top edge: a row half under
it is cut. (WhenBoat's timetable headers scroll with their rows today, as
the selftest's second case checks; a sticky one would be caught the same
way.) A control's own frame counts too on a main screen: an unlabelled
container around labelled nodes (a selected segment's pill) clipped to the
top of the scroller that starts at the status bar's bottom, its text whole
below, is cut (its whole height is unknown, so one with no sibling of its
class, left edge and width that starts exactly on that edge is). And no
labelled node of the app may straddle `top` (the status bar's bottom: or sit above it, under the status
bar) or `bottom`. `required`: a node (a string's text) that must show whole,
its button's own box (its clickable parent) ending above <required bottom>
(the gesture bar); "required" with y -1 when
it isn't on screen.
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
    """Each node with its bounds; `ui` is a dump's path or its parsed tree."""
    tree = ui if isinstance(ui, ET.ElementTree) else ET.parse(ui)
    for n in tree.iter("node"):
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
    """No-break and narrow no-break spaces (Android keeps `10:10 AM` on one line) as plain spaces,
    and no word joiners (U+2060: the widget keeps `出发` whole in `09:35 出发`)."""
    return (s or "").replace("\u00a0", " ").replace("\u202f", " ").replace("\u2060", "")


def contains(ui, wanted):
    wanted = spaced(wanted).strip()
    return any(wanted in spaced(n.get("text")) or wanted in spaced(n.get("content-desc")) for n, _ in nodes(ui))


def shade(dumpsys, package):
    """The package's posted notifications as a dump: a node per title, text and subtext."""
    root, ours = ET.Element("hierarchy"), False
    for line in dumpsys.splitlines():
        # Only the posted list: the archive and the snoozed ones come after it.
        if root.find("node") is not None and re.match(r"  \S", line):
            break
        record = re.match(r"\s+NotificationRecord\(\S+ pkg=(\S+)", line)
        if record:
            ours = record[1] == package
        field = re.match(r"\s+android\.(title|text|subText)=\S+ \((.*)\)$", line)
        if ours and field:
            ET.SubElement(root, "node", {"package": package, "text": field[2], "bounds": "[0,0][0,0]"})
    return ET.tostring(root, encoding="unicode")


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


# How much of a list row's own padding may pass under its container's edge
# (9 dp at 420 dpi): the rows' text sits 30 px or more inside them.
ROW_PAD = 24
# How much of the next list row may show above its container's bottom: the
# blank edge above the row's text, which reads as space under the row before.
ROW_PEEK = 8


def pinned_tops(labelled, scrollers, ancestors):
    """Each scroller's top edge (px), below a sticky header sitting at its top when one has
    a labelled node under it, and the sticky headers' node ids. Of two overlapping nodes the
    header is the one nearer the scroller's top (the shorter when they're level); a node and
    its own ancestor never count."""
    tops, pinned = {}, set()
    for ci, c in enumerate(scrollers):
        inside = [(n, b) for n, b in labelled if c[0] <= b[0] and b[2] <= c[2] and b[3] > c[1] and b[1] < c[3]]
        edge = c[1]
        for n, a in inside:
            if a[1] > c[1] + 20 or a[3] <= c[1] + 3:
                continue
            for m, b in inside:
                if m is n or any(x is m for x in ancestors(n)) or any(x is n for x in ancestors(m)):
                    continue
                overlap = min(a[3], b[3]) - max(a[1], b[1])
                if overlap <= 3 or min(a[2], b[2]) <= max(a[0], b[0]):
                    continue
                da, db = abs(a[1] - c[1]), abs(b[1] - c[1])
                if da < db - 1 or (abs(da - db) <= 1 and a[3] - a[1] < b[3] - b[1]):
                    edge = max(edge, a[3])
                    pinned.add(id(n))
                    break
        tops[ci] = edge
    return tops, pinned


# The main screen's table draws its column heads between the day heading and the first
# row, and hides them from accessibility, so no dump lists them. From the heading's
# bottom: the heads' top, and the first row's top (84 px in every language measured).
HEADS = (10, 84)


def edges(ui, package, top, bottom, required=None, required_bottom=None, boxes=None):
    """The first cut at an edge, as (kind, y, up, down, text), or None: how far to move the
    content up, or down, to mend it (hide or show the node whole), 0 when unknown (a node
    clipped to its container's edge whose whole height no sibling tells: the same class,
    left edge and width, as a timetable row's)."""
    tree = ET.parse(ui)
    all_nodes = [(n, b) for n, b in nodes(tree) if n.get("package") == package]
    scrollers = [b for n, b in all_nodes if n.get("scrollable") == "true" and b[3] > b[1]]
    parent = {c: p for p in tree.iter() for c in p}

    def ancestors(n):
        out = []
        while n in parent:
            n = parent[n]
            out.append(n)
        return out

    labelled = [(n, b) for n, b in all_nodes if label(n) and b[3] > b[1] and n.get("scrollable") != "true"]
    tops, pinned = pinned_tops(labelled, scrollers, ancestors)
    if required:
        hit = find(ui, required, box=True)
        if not hit:
            return ("required", -1, 0, 0, required)
        # The control's own box (the button around the text), when it has one: the
        # whole button must end above the line, not just its text.
        bottom_of = hit[3]
        for n, b in all_nodes:
            if tuple(b) == tuple(hit) and label(n):
                for a in ancestors(n):
                    ab = [int(v) for v in re.findall(r"\d+", a.get("bounds") or "")]
                    if len(ab) == 4 and a.get("clickable") == "true" and ab[3] - ab[1] <= 300:
                        bottom_of = max(bottom_of, ab[3])
                        break
                break
        if bottom_of > required_bottom:
            return ("required", bottom_of, bottom_of - required_bottom + 8, 0, required)

    def whole_height(n, b, kin=False):
        """The tallest sibling's height: same class, left edge and width (with `kin`, not the
        node's own ancestors or descendants, which a clip cuts the same)."""
        skip = set(id(x) for x in ancestors(n)) | set(id(x) for x in n.iter("node")) if kin else {id(n)}
        hs = [
            o[3] - o[1]
            for m, o in all_nodes
            if id(m) not in skip and m.get("class") == n.get("class") and abs(o[0] - b[0]) <= 2 and abs(o[2] - b[2]) <= 2
        ]
        return max(hs) if hs else None

    def inside(b):
        """The scroller that holds b, or None."""
        for c in scrollers:
            if c[0] <= b[0] and b[2] <= c[2] and b[1] >= c[1] - 1 and b[3] <= c[3] + 1 and (b[0], b[1], b[2], b[3]) != tuple(c):
                return c
        return None

    def interior(b):
        c = inside(b)
        return c is not None and b[1] > c[1] + 1 and b[3] < c[3] - 1

    # Each row's whole height, as seen in this scene's earlier dumps (STORE_HEIGHTS, a
    # JSON file the script keeps per scene): a row clipped at an edge now was whole
    # inside the list before the last move.
    import json

    cache_path = os.environ.get("STORE_HEIGHTS")
    seen = {}
    if cache_path and os.path.exists(cache_path):
        with open(cache_path, encoding="utf-8") as f:
            seen = json.load(f)
    key = lambda n: f"{n.get('class')}|{label(n)}"
    for n, b in labelled:
        if interior(b):
            seen[key(n)] = b[3] - b[1]
    if cache_path:
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump(seen, f)

    def row_height(n, b):
        """(whole height or None, exact): this node's own from an earlier dump in the
        scene; else, where its siblings (the same class, left edge and width, wholly
        inside the list) all share one height, that one (a node shorter is clipped,
        one as tall whole); else (rows of one, two or three lines, whose clipped
        three-line row can look like a whole one-line row) unknown."""
        h = b[3] - b[1]
        if key(n) in seen:
            return seen[key(n)], True
        hs = {
            o[3] - o[1]
            for m, o in all_nodes
            if m is not n and m.get("class") == n.get("class") and abs(o[0] - b[0]) <= 2 and abs(o[2] - b[2]) <= 2
            and (interior(o) or inside(o) is None)
        }
        if len(hs) != 1:
            return None, False
        x = hs.pop()
        # Short siblings are text, not rows: a heading of another size shares the title's
        # left edge and width, and says nothing about its height.
        if x < 100:
            return None, False
        return (x if h < x - 2 else h), True

    # A control's own box on a main screen: an unlabelled container (a selected
    # segment's pill, a button's frame) around labelled nodes, clipped to the top
    # of the screen's scroller (the status bar's bottom) while its text still
    # shows whole below it (Woodstock's `Towards Oakland` pill, cut flat under
    # the status bar, passed). Its whole height is unknown (a clip
    # cuts its own frame and background the same), so one that starts on that
    # edge with no sibling of its class, left edge and width is cut; rows with
    # siblings of their own height that merely start there are whole.
    for n, b in all_nodes:
        if label(n) or n.get("scrollable") == "true" or not 40 <= b[3] - b[1] <= 300:
            continue
        inner = [label(m) for m in n.iter("node") if m is not n and label(m)]
        if not inner:
            continue
        h = b[3] - b[1]
        full = whole_height(n, b, kin=True)
        for c in scrollers:
            if abs(c[1] - top) > 1 or not (c[0] <= b[0] and b[2] <= c[2]) or abs(b[1] - c[1]) > 1:
                continue
            if (b[0], b[2]) == (c[0], c[2]):
                continue
            if full is None or h < full - 2:
                return ("top", b[1], h, (full - h) if full else 0, inner[0])

    # The table's column heads, unseen in the dump, under a day heading (STORE_DAY_HEADS:
    # the engine's words for it, tab-separated) that shows whole.
    days = set(filter(None, os.environ.get("STORE_DAY_HEADS", "").split("\t")))
    for n, b in all_nodes:
        if label(n) not in days:
            continue
        for c in scrollers:
            y0, y1 = b[3] + HEADS[0], b[3] + HEADS[1]
            if c[0] <= b[0] and b[2] <= c[2] and c[1] <= b[1] and y0 < c[3] - 1 and y1 > c[3] + 1:
                return ("bottom", y1, y1 - c[3], c[3] - y0, f"heads under {label(n)}")

    if boxes is not None:
        # For `solve`: each labelled node of a list, its whole box (y0, y1; None where
        # unknown) and how much of it may pass an edge, by the list it scrolls in.
        for n, b in all_nodes:
            text = label(n)
            if not text or b[3] <= b[1] or n.get("scrollable") == "true":
                continue
            lists = [a for a in ancestors(n) if a.get("scrollable") == "true" and a.get("package") == package]
            if not lists:
                continue
            c = [int(v) for v in re.findall(r"\d+", lists[0].get("bounds") or "")]
            h = b[3] - b[1]
            full, exact = row_height(n, b)
            pad = ROW_PAD if exact and full and 100 <= full <= 260 and (b[2] - b[0]) >= 0.7 * (c[2] - c[0]) else 0
            if full is None and abs(b[1] - c[1]) <= 1:
                boxes.append((tuple(c), None, b[3], 0, text))
            elif full is None and abs(b[3] - c[3]) <= 1:
                boxes.append((tuple(c), b[1], None, 0, text))
            else:
                y0, y1 = b[1], b[3]
                if full and h < full - 2:
                    if b[1] <= c[1] + 1:
                        y0 = b[3] - full
                    else:
                        y1 = b[1] + full
                boxes.append((tuple(c), y0, y1, pad, text))
        return None

    for n, b in all_nodes:
        text = label(n)
        if not text or b[3] <= b[1] or n.get("scrollable") == "true" or id(n) in pinned:
            continue
        h = b[3] - b[1]
        full, exact = row_height(n, b)
        # Cut by the container that scrolls it. Compose reports a node that
        # crosses the container's edge either whole (then it straddles the edge)
        # or clipped to it (then it ends on the edge, shorter than its siblings).
        for ci, c in enumerate(scrollers):
            if not (c[0] <= b[0] and b[2] <= c[2]) or b[3] <= c[1] or b[1] >= c[3]:
                continue
            # A list row's own padding may pass under the container's edge, never its
            # text: up to ROW_PAD of a row (a node of its siblings' height, at least 70%
            # of the container's width, 100 to 260 px tall) whose text sits 30 px or
            # more inside it. Woodstock's timetable rows differ in height (one, two or
            # three lines), so no place showed every row to the last pixel.
            pad = ROW_PAD if exact and full and 100 <= full <= 260 and (b[2] - b[0]) >= 0.7 * (c[2] - c[0]) else 0
            # Half under a sticky header at the container's top (its bottom is the edge there).
            ct = tops[ci]
            if ct > c[1] and b[1] < ct - 1 and b[3] > ct + 1:
                return ("top", b[1], b[3] - ct, ct - b[1], text)
            # The next row's first few px at the bottom (its blank edge, never its text): not
            # a cut. WhenBoat's Vietnamese main screen had no other place that keeps the
            # travel buttons: 5 px of a row showed there.
            if (
                0 < c[3] - b[1] <= ROW_PEEK
                and (b[2] - b[0]) >= 0.7 * (c[2] - c[0])
                and 100 <= (whole_height(n, b) or 0) <= 260
            ):
                continue
            # A clipped node, its height unknown, flush with an edge: cut, by an unknown amount.
            if full is None and abs(b[1] - c[1]) <= 1:
                return ("top", b[1], h, 0, text)
            if full is None and abs(b[3] - c[3]) <= 1:
                return ("bottom", b[3], 0, h, text)
            # Its whole box: a clipped node reaches its whole height past the edge it's
            # clipped at (Compose may clip it short of the list's own edge, or not at all:
            # a 153 px row reported [1991, 2117] under a list ending at 2097).
            y0, y1 = b[1], b[3]
            if full and h < full - 2:
                if b[1] <= c[1] + 1:
                    y0 = b[3] - full
                else:
                    y1 = b[1] + full
            if y0 < c[1] - 1 - pad and y1 > c[1] + 1:
                return ("top", y0, y1 - c[1], c[1] - y0, text)
            if y0 < c[3] - 1 and y1 > c[3] + 1 + pad:
                return ("bottom", y1, y1 - c[3], c[3] - y0, text)
        if b[1] < top < b[3]:
            return ("top", b[1], b[3] - top, top - b[1], text)
        if b[1] < bottom < b[3]:
            return ("bottom", b[3], b[3] - bottom, bottom - b[1], text)
    return None


def widget_top(ui, wanted):
    """The top of the widget around the first node whose text or description contains one
    of `wanted` (a check's alternatives; a string is one), case ignored: the outermost of its
    ancestors (itself included) under 1200 px tall, so the launcher's page (a screen's
    height) isn't taken for it. None when no node shows one. Spanish writes `inicio de viaje
    a las 10:10` capitalized at a line's start, as the widget's ferry line does."""
    tree = ET.parse(ui)
    parent = {c: p for p in tree.iter() for c in p}
    if isinstance(wanted, str):
        wanted = [wanted]
    wanted = [w for w in (spaced(w).strip().casefold() for w in wanted) if w]
    for n, b in nodes(tree):
        shown = (spaced(n.get("text")).casefold(), spaced(n.get("content-desc")).casefold())
        if not any(w in f for w in wanted for f in shown):
            continue
        top, m = b[1], n
        while m in parent:
            m = parent[m]
            ab = [int(v) for v in re.findall(r"\d+", m.get("bounds") or "")]
            if len(ab) != 4 or ab[3] - ab[1] >= 1200:
                break
            top = ab[1]
        return top
    return None


def solve(ui, package, top, bottom):
    """How far to move a list's content up (negative: down) to the nearest place where
    no row of it is cut at either edge, from one dump: every row's whole box as `edges`
    sees it, moved within what the dump knows (never so far that a row it hasn't seen
    comes in). None when there's no such place within it. A list of rows of three
    heights rarely meets both edges at once; the step-by-step search went past every
    place in 40 moves (Woodstock's zh-Hans timetable)."""
    boxes = []
    edges(ui, package, top, bottom, boxes=boxes)
    if not boxes:
        return None
    by = {}
    for c, y0, y1, pad, _ in boxes:
        by.setdefault(c, []).append((y0, y1, pad))
    c, rows = max(by.items(), key=lambda kv: len(kv[1]))
    known = [(y0, y1, pad) for y0, y1, pad in rows if y0 is not None and y1 is not None]
    if not known:
        return None
    lo = min(0, min(y0 for y0, _, _ in known) - c[1])
    hi = max(0, max(y1 for _, y1, _ in known) - c[3])
    for d in sorted(range(lo, hi + 1), key=lambda d: (abs(d), d)):
        ok = True
        for y0, y1, pad in rows:
            if y0 is None:  # clipped at the top, its top unknown: only hidden wholly
                ok = y1 - d <= c[1] + 1
            elif y1 is None:  # clipped at the bottom: only hidden wholly
                ok = y0 - d >= c[3] - 1
            else:
                a, z = y0 - d, y1 - d
                ok = not (a < c[1] - 1 - pad and z > c[1] + 1) and not (a < c[3] - 1 and z > c[3] + 1 + pad)
            if not ok:
                break
        if ok:
            return d
    return None


def selftest():
    """The edge rules on recorded cases; the first failure, or None."""
    import tempfile

    # The shade: the app's posted notifications only, not another app's or a snoozed one.
    record = "    NotificationRecord(0x1: pkg=%s user=0)\n                android.title=String (%s)\n"
    posted = "  Notification List:\n" + record % ("p", "Leave by 4:25 · 5:00 ferry") + record % ("q", "other")
    got = [n.get("text") for n in ET.fromstring(shade(posted + "  Snoozed notifications:\n" + record % ("p", "old"), "p"))]
    if got != ["Leave by 4:25 · 5:00 ferry"]:
        return f"the shade's notifications: {got}"

    def dump(rows, header):
        # A 1080x2160 timetable: the list from y=300, a day header at `header`, rows of 220 px.
        out = ['<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">',
               '<node package="p" class="android.view.View" scrollable="true" bounds="[0,300][1080,2000]">']
        if header > 300:
            out.append('<node package="p" class="android.widget.TextView" text="Timetable" bounds="[40,330][700,410]"/>')
        out.append(f'<node package="p" class="android.widget.TextView" text="TODAY · TUE DEC 8" bounds="[40,{header}][1040,{header + 80}]"/>')
        for i, y in enumerate(rows):
            out.append(f'<node package="p" class="android.view.View" text="row {i}" bounds="[0,{y}][1080,{y + 220}]"/>')
        out.append("</node></node></hierarchy>")
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write("".join(out))
        f.close()
        return f.name

    # Sticky: the header stays at the top, row 0 half under it (300..520 under 300..380).
    cut = edges(dump([300 + i * 220 for i in range(8)], 300), "p", 80, 2100)
    if not cut or cut[0] != "top" or cut[4] != "row 0" or cut[1:4] != (300, 220 - 80, 80):
        return f"a row half under a sticky header isn't cut at its bottom: {cut}"
    # Scrolling headers (WhenBoat's today): the title, the header, then the rows; nothing overlaps or is cut.
    cut = edges(dump([500 + i * 220 for i in range(6)], 420), "p", 80, 2100)
    if cut:
        return f"a clear list is cut: {cut}"

    def day_heading(bottom):
        # WhenBoat's main screen: the day heading over the table, the list ending at 1887.
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write('<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">'
                '<node package="p" class="android.widget.ScrollView" scrollable="true" bounds="[0,74][1080,1887]">'
                f'<node package="p" class="android.widget.TextView" text="Hoy" bounds="[63,{bottom - 53}][135,{bottom}]"/>'
                "</node></node></hierarchy>")
        f.close()
        return f.name

    os.environ["STORE_DAY_HEADS"] = "Hoy\tMa\u00f1ana"
    try:
        # The heads, 10 to 84 px under the heading, are in no dump: cut at 1872, whole at 1801.
        cut = edges(day_heading(1872), "p", 74, 2160)
        if not cut or cut[:4] != ("bottom", 1956, 69, 5):
            return f"column heads cut at the bottom pass: {cut}"
        cut = edges(day_heading(1801), "p", 74, 2160)
        if cut:
            return f"whole column heads are cut: {cut}"
    finally:
        del os.environ["STORE_DAY_HEADS"]

    def main_screen(pill_top):
        # Woodstock's main screen: the scroller from the status bar's bottom (74),
        # the selected segment's pill (126 px, unlabelled) around its text, then the route.
        pill = [pill_top, pill_top + 126]
        clip = [max(pill[0], 74), pill[1]]
        out = ['<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">',
               '<node package="p" class="android.widget.ScrollView" scrollable="true" bounds="[0,74][1080,2097]">',
               f'<node package="p" class="android.view.View" bounds="[42,{clip[0]}][1038,{clip[1]}]">',
               f'<node package="p" class="android.view.View" bounds="[42,{clip[0]}][540,{clip[1]}]">',
               f'<node package="p" class="android.widget.TextView" text="Towards Oakland" bounds="[117,{pill[0] + 34}][465,{pill[0] + 92}]"/>',
               f'<node package="p" class="android.view.View" bounds="[42,{clip[0]}][540,{clip[1]}]"/>',
               '</node></node>',
               f'<node package="p" class="android.view.View" text="Alameda Landing" bounds="[63,{pill[1] + 63}][1017,{pill[1] + 294}]"/>',
               "</node></node></hierarchy>"]
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write("".join(out))
        f.close()
        return f.name

    def rows(heights, top):
        # Woodstock's timetable: the list from 211 to 2097, rows of one, two or
        # three lines starting at `top`; the last row's padding past the bottom.
        out = ['<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">',
               '<node package="p" class="android.view.View" scrollable="true" bounds="[0,211][1080,2097]">']
        y = top
        for i, hh in enumerate(heights):
            a, z = max(y, 211), min(y + hh, 2097)
            if z > a:
                out.append(f'<node package="p" class="android.widget.Button" text="row {i}" bounds="[63,{a}][1017,{z}]"/>')
            y += hh
        out.append("</node></node></hierarchy>")
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write("".join(out))
        f.close()
        return f.name

    day = [129, 129, 129, 153, 129, 153, 129, 153, 198, 129, 153, 198]
    heights = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    heights.close()
    os.remove(heights.name)
    os.environ["STORE_HEIGHTS"] = heights.name
    try:
        # Unseen, a three-line row clipped to a one-line row's height at the bottom is cut.
        cut = edges(rows(day[:11] + [198], 2097 - 129 - sum(day[:11])), "p", 74, 2160)
        if not cut or cut[0] != "bottom" or cut[4] != "row 11":
            return f"an unseen three-line row clipped to one line passes: {cut}"
        # Seen whole first (every row inside the list), then: a one-line row flush with
        # the top is whole, and the three-line row's last 7 px (padding) past the bottom too.
        edges(rows(day, 300), "p", 74, 2160)
        cut = edges(rows(day, 2104 - sum(day)), "p", 74, 2160)
        if cut:
            return f"a row with only its padding under the edge, or a whole short row, is cut: {cut}"
        cut = edges(rows(day[:11] + [198], 2097 - 129 - sum(day[:11])), "p", 74, 2160)
        if not cut or cut[4] != "row 11":
            return f"a seen three-line row clipped to one line passes: {cut}"
        # A two-line row reported 126 of its 153 px, to 20 px past the list's end (2097): its
        # whole box reaches 47 px past it, so its note's line is cut.
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write('<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">'
                '<node package="p" class="android.view.View" scrollable="true" bounds="[0,200][1080,2097]">'
                '<node package="p" class="android.widget.Button" text="two-line row" bounds="[63,1000][1017,1153]"/>'
                '<node package="p" class="android.widget.Button" text="last two-line row" bounds="[63,1991][1017,2117]"/>'
                "</node></node></hierarchy>")
        f.close()
        cut = edges(f.name, "p", 74, 2160)
        if not cut or cut[0] != "bottom" or cut[4] != "last two-line row":
            return f"a row reported short of its whole height past the list's end passes: {cut}"
        # The next row's first 5 px at the bottom (its blank edge): not a cut. 20 px: cut.
        for peek, want in ((5, None), (20, "row 11")):
            cut = edges(rows([129] * 12, 2097 - peek - 11 * 129), "p", 74, 2160)
            if (cut and cut[4]) != want:
                return f"a row showing {peek} px at the bottom: {cut}"
        # A timetable's title, 90 px tall, with its last 36 px under the list's top, over a
        # 37 px day heading of the same width (WhenBoat's in Vietnamese): cut.
        f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
        f.write('<hierarchy><node package="p" class="android.view.View" bounds="[0,0][1080,2160]">'
                '<node package="p" class="android.view.View" scrollable="true" bounds="[0,211][1080,2160]">'
                '<node package="p" class="android.widget.TextView" text="Timetable" bounds="[63,211][1017,247]"/>'
                '<node package="p" class="android.widget.TextView" text="TODAY" bounds="[63,400][1017,437]"/>'
                "</node></node></hierarchy>")
        f.close()
        cut = edges(f.name, "p", 74, 2160)
        if not cut or cut[4] != "Timetable":
            return f"a title clipped to a heading's height passes: {cut}"
        # 40 px of the first row under the top: cut (its text).
        cut = edges(rows(day, 171), "p", 74, 2160)
        if not cut or cut[0] != "top" or cut[4] != "row 0":
            return f"a row 40 px under the list's top passes: {cut}"
    finally:
        os.environ.pop("STORE_HEIGHTS", None)
        if os.path.exists(heights.name):
            os.remove(heights.name)

    # A home-screen widget: its top is its outermost ancestor under a screen's height,
    # not the launcher's page around it.
    f = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
    f.write('<hierarchy><node package="l" class="android.widget.FrameLayout" bounds="[0,0][1080,2160]">'
            '<node package="l" class="android.view.ViewGroup" bounds="[0,180][1080,1900]">'
            '<node package="l" class="android.widget.FrameLayout" bounds="[42,420][1038,760]">'
            '<node package="l" class="android.widget.TextView" text="10:10 ferry" bounds="[90,600][600,660]"/>'
            "</node></node></node></hierarchy>")
    f.close()
    if widget_top(f.name, "10:10 ferry") != 420:
        return f"a widget's top isn't its own box's: {widget_top(f.name, '10:10 ferry')}"
    # Spanish: the check's first alternative lower-case, the widget's line capitalized
    # (`Inicio de viaje a las 10:10`), and a Chinese word held whole by word joiners.
    f2 = tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False, encoding="utf-8")
    f2.write('<hierarchy><node package="l" class="android.widget.FrameLayout" bounds="[0,0][1080,2160]">'
             '<node package="l" class="android.widget.FrameLayout" bounds="[42,396][500,960]">'
             '<node package="l" class="android.widget.TextView" text="Inicio de viaje a las 10:10" bounds="[90,600][480,700]"/>'
             '<node package="l" class="android.widget.TextView" text="09:35 \u51fa\u2060\u53d1" bounds="[90,450][480,560]"/>'
             "</node></node></hierarchy>")
    f2.close()
    try:
        es = widget_top(f2.name, ["inicio de viaje a las 10:10", "inicio de viaje a las 10:10 a. m."])
        if es != 396:
            return f"a widget whose line starts capitalized isn't found by the check's lower-case words: {es}"
        if widget_top(f2.name, ["09:35 \u51fa\u53d1"]) != 396:
            return "a widget's Chinese word held by a word joiner isn't found by its plain words"
        if widget_top(f2.name, ["10:25 ferry"]) is not None:
            return "a widget is found by words it doesn't show"
    finally:
        os.remove(f2.name)
    # The pill 7 px under the status bar, its text whole: cut. Below it, clear: whole.
    cut = edges(main_screen(67), "p", 74, 2097)
    if not cut or cut[0] != "top" or cut[4] != "Towards Oakland":
        return f"a segment's pill cut under the status bar passes: {cut}"
    cut = edges(main_screen(116), "p", 74, 2097)
    if cut:
        return f"a whole segment's pill is cut: {cut}"
    return None


def main(a):
    if a[0] == "selftest":
        why = selftest()
        if why:
            sys.exit(f"store-android-ui.py selftest: {why}")
        print("store-android-ui.py selftest: ok")
        return
    if a[0] == "text":
        print(text(a[1], a[2], a[3], a[4]))
    elif a[0] == "find":
        hit = find(a[1], a[2], a[3] if len(a) > 3 else "any")
        if not hit:
            sys.exit(1)
        print(*hit)
    elif a[0] in ("id", "idbox"):
        # The center of the <index>th node (from 0) whose resource-id is <package>:id/<name>
        # (and, given <text>, whose text is exactly that).
        want = a[4] if len(a) > 4 else None
        hits = [
            b
            for n, b in nodes(a[1])
            if (n.get("resource-id") or "").endswith(":id/" + a[2]) and (want is None or (n.get("text") or "").strip() == want)
        ]
        i = int(a[3]) if len(a) > 3 else 0
        if len(hits) <= i:
            sys.exit(1)
        b = hits[i]
        print(*b) if a[0] == "idbox" else print((b[0] + b[2]) // 2, (b[1] + b[3]) // 2)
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
    elif a[0] == "solve":
        d = solve(a[1], a[2], int(a[3]), int(a[4]))
        if d is None:
            sys.exit(1)
        print(d)
    elif a[0] == "shift":
        before = {label(n): b[1] for n, b in nodes(a[1]) if label(n)}
        moves = sorted(before[label(n)] - b[1] for n, b in nodes(a[2]) if label(n) in before)
        print(moves[len(moves) // 2] if moves else 0)
    elif a[0] == "widgettop":
        t = widget_top(a[1], a[2:])
        if t is None:
            sys.exit(1)
        print(t)
    elif a[0] == "shade":
        with open(a[1], encoding="utf-8", errors="replace") as f:
            print(shade(f.read(), a[2]))
    elif a[0] == "dump":
        for n, b in nodes(a[1]):
            s = (n.get("text") or "") + (" [" + n.get("content-desc") + "]" if n.get("content-desc") else "")
            if s.strip():
                print(b, s)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
