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
    elif a[0] == "dump":
        for n, b in nodes(a[1]):
            s = (n.get("text") or "") + (" [" + n.get("content-desc") + "]" if n.get("content-desc") else "")
            if s.strip():
                print(b, s)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
