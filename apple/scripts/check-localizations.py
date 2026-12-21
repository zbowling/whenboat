#!/usr/bin/env python3
"""Every app string has a translation in every language.

Reads the .xcloc bundles that `xcodebuild -exportLocalizations` writes
(check-localizations.sh) and fails when any translatable string is missing
a translation, or its translation isn't marked translated, in any of the
apps' languages. The export runs the compiler's own string extraction over
every target, so a key that one target's sources use but its catalog lacks
shows up here untranslated, even when another target's catalog has it.

Skipped: strings marked not to translate, strings with no letters
(`%@ · %@`, `·`), which read the same in every language, and the bundle
names (WhenBoat, Woodstock), which stay as they are.

    apple/scripts/check-localizations.py <export dir>
"""

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

LANGUAGES = ["es", "zh-Hant", "zh-Hans", "tl", "fil", "vi"]
DONE = {"translated", "final", "signed-off"}
BUNDLE_NAMES = {"CFBundleName", "CFBundleDisplayName"}
NS = {"x": "urn:oasis:names:tc:xliff:document:1.2"}


def problems(xliff: Path) -> list[str]:
    out = []
    root = ET.parse(xliff).getroot()
    for file in root.findall("x:file", NS):
        lang = file.get("target-language")
        original = file.get("original", "?")
        for unit in file.iter(f"{{{NS['x']}}}trans-unit"):
            if unit.get("translate") == "no":
                continue
            if original.endswith("InfoPlist.xcstrings") and unit.get("id") in BUNDLE_NAMES:
                continue
            source = unit.findtext("x:source", default="", namespaces=NS)
            if not any(c.isalpha() for c in source):
                continue
            target = unit.find("x:target", NS)
            # An App Shortcut phrase's translation sits in <mrk> children.
            if target is None or not "".join(target.itertext()).strip():
                out.append(f"{original} [{lang}] no translation: {source!r}")
            elif target.get("state", "translated") not in DONE:
                out.append(f"{original} [{lang}] {target.get('state')}: {source!r}")
    return out


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__.strip().splitlines()[-1].strip(), file=sys.stderr)
        return 2
    export = Path(argv[1])
    found = {}
    for xliff in sorted(export.glob("*.xcloc/Localized Contents/*.xliff")):
        found[xliff.stem] = problems(xliff)
    missing = [lang for lang in LANGUAGES if lang not in found]
    if missing:
        print(f"no export for {', '.join(missing)} in {export}", file=sys.stderr)
        return 1
    bad = [p for lang in LANGUAGES for p in found[lang]]
    for p in bad:
        print(p)
    if bad:
        print(
            f"\n{len(bad)} untranslated. Add each key with all six localizations to every catalog of "
            "every target that compiles the file (docs/platforms/apple.md, Language and localized chrome).",
            file=sys.stderr,
        )
        return 1
    print(f"every string translated in {', '.join(LANGUAGES)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
