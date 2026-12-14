#!/usr/bin/env python3
"""Add one release of the Developer ID Mac build to its Sparkle appcast.

  appcast.py --out appcast.xml [--appcast current.xml] --url URL --version N
             --short X.Y.Z --min-system 15.0 --signature SIG --length BYTES
             [--notes notes.txt] [--keep 10]

Reads the live appcast (or starts a new one), puts the new item first and
keeps the newest --keep items. A build number that is already in the feed is
refused: every release needs a new one. --notes is plain text, one paragraph
per blank-line-separated block, shown in Sparkle's update window.
Runbook: docs/release/mac-direct.md.
"""

import argparse
import email.utils
import html
import sys
import xml.etree.ElementTree as ET

SP = "http://www.andymatuschak.org/xml-namespaces/sparkle"
ET.register_namespace("sparkle", SP)
ET.register_namespace("dc", "http://purl.org/dc/elements/1.1/")


def sp(tag: str) -> str:
    return f"{{{SP}}}{tag}"


def new_feed() -> ET.ElementTree:
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    ET.SubElement(channel, "title").text = "WhenBoat for Mac"
    ET.SubElement(channel, "link").text = "https://whenboat.com"
    ET.SubElement(channel, "description").text = "Updates to WhenBoat for Mac, downloaded from whenboat.com."
    ET.SubElement(channel, "language").text = "en"
    return ET.ElementTree(rss)


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--appcast")
    a.add_argument("--out", required=True)
    a.add_argument("--url", required=True)
    a.add_argument("--version", required=True)
    a.add_argument("--short", required=True)
    a.add_argument("--min-system", required=True)
    a.add_argument("--signature", required=True)
    a.add_argument("--length", required=True)
    a.add_argument("--notes")
    a.add_argument("--keep", type=int, default=10)
    o = a.parse_args()

    if not o.url.startswith("https://"):
        sys.exit("error: the update's URL must be https")
    if not o.version.isdigit() or not o.length.isdigit():
        sys.exit("error: --version and --length are whole numbers")

    tree = ET.parse(o.appcast) if o.appcast else new_feed()
    channel = tree.getroot().find("channel")
    if channel is None:
        sys.exit("error: the appcast has no <channel>")
    items = channel.findall("item")
    for it in items:
        if (it.findtext(sp("version")) or "").strip() == o.version:
            sys.exit(f"error: build {o.version} is already in the appcast: bump the build number")
        newest = (it.findtext(sp("version")) or "0").strip()
        if newest.isdigit() and int(newest) > int(o.version):
            sys.exit(f"error: the appcast already has a newer build ({newest}) than {o.version}")

    item = ET.Element("item")
    ET.SubElement(item, "title").text = f"Version {o.short}"
    ET.SubElement(item, "pubDate").text = email.utils.formatdate(usegmt=True)
    ET.SubElement(item, sp("version")).text = o.version
    ET.SubElement(item, sp("shortVersionString")).text = o.short
    ET.SubElement(item, sp("minimumSystemVersion")).text = o.min_system
    if o.notes:
        with open(o.notes, encoding="utf-8") as f:
            blocks = [b.strip() for b in f.read().split("\n\n") if b.strip()]
        ET.SubElement(item, "description").text = "".join(f"<p>{html.escape(b)}</p>" for b in blocks)
    ET.SubElement(
        item,
        "enclosure",
        {"url": o.url, "length": o.length, "type": "application/octet-stream", sp("edSignature"): o.signature},
    )

    for it in items:
        channel.remove(it)
    for it in [item, *items][: o.keep]:
        channel.append(it)

    ET.indent(tree, space="  ")
    tree.write(o.out, encoding="utf-8", xml_declaration=True)
    with open(o.out, "a", encoding="utf-8") as f:
        f.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
