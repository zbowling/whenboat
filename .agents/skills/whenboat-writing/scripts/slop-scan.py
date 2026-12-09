#!/usr/bin/env python3
"""Find process residue, legal speculation and dated status in WhenBoat's text.

Run from anywhere in the repo:

    python3 -I .agents/skills/whenboat-writing/scripts/slop-scan.py [--summary] [PATH ...]

With no PATH it scans every file git tracks or would add. A PATH may be a file or a
directory. It reads comments in code and config, and the text of markdown,
outside fenced code blocks. Strings, identifiers and JSON are never read.

Prints `file:line: patterns: text` for each line with a hit and exits 1 if there are
any. Legitimate hits go in ../references/slop-allow.txt.
"""

from __future__ import annotations

import argparse
import fnmatch
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
ALLOW_FILE = SKILL_DIR / "references" / "slop-allow.txt"

# Never scanned: this skill (its examples quote the patterns), generated
# files, data, and legal texts whose wording isn't ours to edit.
SKIP = [
    ".agents/skills/whenboat-writing/*",
    "*.json",
    "*.jsonc",
    "*.lock",
    "*.lockfile",
    "*.txt",
    "*.xcstrings",
    "*.strings",
    "*.pbxproj",
    "*.xcscheme",
    "*.xcworkspacedata",
    "*.svg",
    "*/worker-configuration.d.ts",
    "android/gradlew",
    "LICENSE",
    "NOTICE",
    "THIRD_PARTY_NOTICES.md",
    "CODE_OF_CONDUCT.md",
    "*/licenses/*",
    "web/src/pages/terms.md",
    "web/src/pages/privacy.md",
    "web/src/pages/licenses.md",
    # Dated design studies: each records one exploration as it was.
    "docs/design/studies/*",
    "web/brand/studies/*",
]

SLASH = {".swift", ".kt", ".kts", ".ts", ".tsx", ".js", ".mjs", ".cjs",
         ".css", ".scss", ".gradle", ".java", ".m", ".h", ".c"}
HASH = {".sh", ".py", ".yml", ".yaml", ".toml", ".properties", ".example",
        ".gitignore", ".prettierignore", ".editorconfig", ".xcconfig",
        ".pro", ".cfg", ".swiftlint", ".swift-format"}
HASH_NAMES = {"Makefile", "_headers", "_redirects", ".gitignore", ".gitattributes"}
ANGLE = {".xml", ".plist", ".entitlements", ".xcprivacy", ".html"}
MIXED = {".astro"}  # frontmatter script plus HTML comments
MARKDOWN = {".md", ".mdx"}

DATE = r"20\d\d-[01]\d-[0-3]\d"

# Patterns read in code comments (and in README and CHANGELOG text).
PROCESS = {
    "owner": re.compile(
        r"(?i)\b(the|an?|our)\s+owner(?:'s)?\b(?!\s+of\b)"
        r"|\bowner\s+(asked|wanted|said|decided|approved|chose|wants|reported)\b"
    ),
    "review-residue": re.compile(
        r"(?i)\b(code[- ])?review\s+(finding|findings|fix|fixes|round)\b"
        r"|\b(first|second|third|fourth|fifth|parity|pre-ship|design|accessibility|a11y)\s+review\b"
        r"|\breview(ed)?\s+(on\s+)?" + DATE +
        r"|\bMARK:\s*Review\b"
    ),
    "round-n": re.compile(
        r"(?i)(?:\(|,\s*|\b(?:in|from|after|since|this|that|the|study|second|third)\s+)round\s+[0-9]+\b"
        r"(?!\s*(down|up|to|half|s\b|seconds|minutes|min\b|m\b|%))"
    ),
    "for-now": re.compile(r"(?i)\bfor now\b"),
    "as-requested": re.compile(
        r"(?i)\bas (you |was |were |the owner )?(requested|discussed|agreed)\b(?!\s+now)"
        r"|\bper (the|your) (owner|request|review|feedback|discussion|conversation|chat)\b"
        r"|\bper (owner|review|feedback)\b"
        r"|\b(you|the user) (asked|requested|wanted|wants)\b"
        r"|\brequested by\b"
    ),
    "finding-n": re.compile(r"(?i)\bfinding\s+#?[0-9]+\b"),
    "draft": re.compile(r"\bDRAFT\b"),
    "build-history": re.compile(
        r"(?i)\badded (in|after|for) (build|code review|review|the review|round|beta)\b"
        r"|\btemporary until\b|\buntil (it is |it's )?approved\b"
        r"|\b(since|until)\s+" + DATE + r"\b"
    ),
    "todo-person": re.compile(r"(?i)\b(TODO|FIXME)\s*\(\s*(owner|agent|claude|ai|me|later|someone)\s*\)"),
    "decision-date": re.compile(
        r"(?i)\b(decision|decisions|decided|agreed|approved|asked|chose|chosen|reported|report|review|direction|sign-?off|feedback)\b"
        r"[^\n.;]{0,30}?\b" + DATE + r"\b"
        r"|\b" + DATE + r"\b[^\n.;]{0,6}\b(decision|review)\b"
    ),
    "agent": re.compile(
        r"\bClaude\b|\bLLM\b|(?i:\b(AI|model)-(generated|written)\b)"
        r"|(?i:\b(the|an|this|each|every|another)\s+(sub-?)?agents?\b)(?!/)"
    ),
    "plan": re.compile(
        r"(?i)\bwe('ll| will| plan| intend| decided| chose)\b"
        r"|\b(later|next|future|follow-?up) (PR|commit|round|session|pass)\b"
        r"|\bin a (later|future) (build|release|version|PR)\b"
        r"|\bwill be (added|moved|replaced|removed|done) (later|soon)\b"
        r"|(?<![\"'“`])\bcoming soon\b"
    ),
}

# Patterns read everywhere this script reads.
EVERYWHERE = {
    "legal": re.compile(
        r"(?i)copyrightab|copyright-able|\bno-go\b|written (permission|authori[sz]ation)"
        r"|permission from|legal(ly)? (risk|review|question|opinion|advice|status|basis|exposure)"
        r"|\binfring|fair use|guideline 5\.2|\bpublic domain\b"
        r"|\bterms (allow|forbid|restrict|require|permit|prohibit)"
        r"|\b(may|can|cannot|can't|could) (legally )?(redistribute|republish|rehost)\b"
        r"|licen[cs]e (terms|grant|obligations?) (of|for|on) (the )?(data|feed|timetable|gtfs)"
        r"|\b(ODbL|ODC-By|CC[- ]BY[\w.-]*|licen[cs]e)\s+(requires|require|obliges|demands|forbids|allows)\b"
        r"|\bshare-alike (applies|obligation|clause)"
        r"|\bpublic agenc(y|ies)\b"
    ),
    "unverified": re.compile(r"\bUNVERIFIED\b"),
    "owner-asked": re.compile(r"(?i)\bowner (asked|wanted|said|requested|wants|told|reported|chose)\b"),
    "owner-dated": re.compile(
        r"(?i)\bowner(?:'s)?\s+(decision|report|direction|request|approval|feedback)s?\b[^\n.;]{0,25}?" + DATE +
        r"|\bthe owner should know\b|\bthe owner approved\b|\bthe owner's OK isn't\b"
    ),
    "puffery": re.compile(
        r"(?i)\b(seamless(ly)?|leverag(e|es|ed|ing)|delve|crucial(ly)?|pivotal|empower(s|ing)?"
        r"|cutting-edge|world-class|game-chang\w*|it'?s worth noting|in conclusion|tapestry|a testament)\b"
    ),
}
UNVERIFIED_OK = {"docs/state.md", "docs/testing.md"}
# Dated pages: dates and history belong here.
DATED = {"CHANGELOG.md", "docs/state.md", "docs/testing.md", "docs/release/testflight.md"}
# Markdown read with the code-comment patterns too: the pages a visitor reads first.
PUBLIC_MD = {"README.md", "CHANGELOG.md", "CONTRIBUTING.md", "android/README.md",
             "service/README.md", "web/README.md"}

README_HEADING = re.compile(
    r"(?i)^#{1,6}\s+(status|project status|release status|roadmap|deployed|progress"
    r"|what's next|next steps|coming soon|current state|todo)\s*$"
)
README_DATE = re.compile(
    r"(?i)\b(since|as of|deployed|live|shipped|built|added|released|merged|launched)\b"
    r"[^\n.]{0,25}\b" + DATE + r"\b(?!T)"
    r"|^#{1,6}\s.*\b" + DATE + r"\b"
)


def repo_root() -> Path:
    out = subprocess.run(["git", "rev-parse", "--show-toplevel"],
                         capture_output=True, text=True, check=True)
    return Path(out.stdout.strip())


def tracked(root: Path, paths: list[str]) -> list[str]:
    # Untracked files too (not ignored ones), so a new file is checked before `git add`.
    cmd = ["git", "-C", str(root), "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--"]
    cmd += [str(Path(p).resolve().relative_to(root)) for p in paths] if paths else []
    out = subprocess.run(cmd, capture_output=True, check=True).stdout
    return sorted({p for p in out.decode().split("\0") if p})


def skipped(path: str) -> bool:
    return any(fnmatch.fnmatch(path, g) for g in SKIP)


def kind(path: str) -> str | None:
    p = Path(path)
    ext = p.suffix.lower()
    if ext in MARKDOWN:
        return "md"
    if ext in SLASH:
        return "slash"
    if ext in MIXED:
        return "mixed"
    if ext in ANGLE:
        return "angle"
    if ext in HASH or p.name in HASH_NAMES or p.name.startswith(".swiftlint"):
        return "hash"
    return None


SLASH_LINE = re.compile(r"(?:^|[\s;,(){}\[\]])//+(.*)")
HASH_LINE = re.compile(r"(?:^|\s)#+(?!!)(.*)")


def comments(lines: list[str], how: str):
    """Yield (line number, comment text) for each commented line."""
    in_block = False  # inside /* */
    in_angle = False  # inside <!-- -->
    in_fence = False  # inside ``` in markdown
    for n, line in enumerate(lines, 1):
        if how == "md":
            if line.lstrip().startswith(("```", "~~~")):
                in_fence = not in_fence
                continue
            if not in_fence:
                yield n, line
            continue
        text = []
        rest = line
        if how in ("slash", "mixed"):
            if in_block:
                end = rest.find("*/")
                text.append(rest if end < 0 else rest[:end])
                if end < 0:
                    yield n, " ".join(text)
                    continue
                in_block = False
                rest = rest[end + 2:]
            start = rest.find("/*")
            m = SLASH_LINE.search(rest)
            if start >= 0 and (m is None or start < m.start(1)):
                end = rest.find("*/", start + 2)
                text.append(rest[start + 2:] if end < 0 else rest[start + 2:end])
                in_block = end < 0
            elif m:
                text.append(m.group(1))
        if how in ("angle", "mixed"):
            if in_angle:
                end = rest.find("-->")
                text.append(rest if end < 0 else rest[:end])
                in_angle = end < 0
            else:
                start = rest.find("<!--")
                if start >= 0:
                    end = rest.find("-->", start)
                    text.append(rest[start + 4:] if end < 0 else rest[start + 4:end])
                    in_angle = end < 0
        if how == "hash":
            if n == 1 and line.startswith("#!"):
                continue
            m = HASH_LINE.search(line)
            if m:
                text.append(m.group(1))
        if text:
            yield n, " ".join(text)


def load_allow() -> list[tuple[str, str, str]]:
    rules = []
    if not ALLOW_FILE.exists():
        return rules
    for raw in ALLOW_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 2)
        glob = parts[0]
        pattern = parts[1] if len(parts) > 1 else "*"
        needle = parts[2] if len(parts) > 2 else ""
        rules.append((glob, pattern, needle))
    return rules


def allowed(rules, path: str, pattern: str, text: str) -> bool:
    for glob, pat, needle in rules:
        if fnmatch.fnmatch(path, glob) and pat in ("*", pattern) and needle in text:
            return True
    return False


def scan(root: Path, path: str, rules):
    how = kind(path)
    if how is None or skipped(path):
        return
    try:
        lines = (root / path).read_text(encoding="utf-8").splitlines()
    except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
        return
    is_readme = Path(path).name.lower() == "readme.md"
    public_md = path in PUBLIC_MD
    checks = dict(EVERYWHERE)
    if how != "md" or public_md:
        checks.update(PROCESS)
    elif how == "md":
        for pid in ("finding-n", "draft", "build-history", "decision-date"):
            checks[pid] = PROCESS[pid]
    if path in UNVERIFIED_OK:
        checks.pop("unverified", None)
    if path in DATED:
        for pid in ("decision-date", "build-history", "owner-dated"):
            checks.pop(pid, None)
    if is_readme:
        checks["readme-section"] = README_HEADING
        checks["readme-date"] = README_DATE
    found_at: dict[int, list[str]] = {}
    seen = list(comments(lines, how))
    for i, (n, text) in enumerate(seen):
        found = [pid for pid, rx in checks.items() if rx.search(text)]
        # A phrase wrapped onto the next comment line ("decision\n// DATE").
        if i + 1 < len(seen) and seen[i + 1][0] == n + 1:
            nxt = seen[i + 1][1]
            joined = text.rstrip() + " " + re.sub(r"^\s*(///?|\*|#|>)?\s*", "", nxt)
            found += [pid for pid, rx in checks.items()
                      if pid not in found and rx.search(joined) and not rx.search(nxt)]
        found = [pid for pid in found if not allowed(rules, path, pid, lines[n - 1])]
        if found:
            found_at[n] = found
    for n, found in found_at.items():
        yield n, found, lines[n - 1].strip()


def area(path: str) -> str:
    top = path.split("/", 1)[0]
    if top == "docs":
        return "docs (markdown)"
    if path.endswith((".md", ".mdx")):
        return f"{top} (markdown)" if "/" in path else "root (markdown)"
    return f"{top} (code comments)" if "/" in path else "root (config)"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("paths", nargs="*", help="files or directories (default: every tracked file)")
    ap.add_argument("--summary", action="store_true", help="print counts by area and pattern after the hits")
    ap.add_argument("--quiet", action="store_true", help="print only the summary")
    args = ap.parse_args()

    root = repo_root()
    rules = load_allow()
    by_area: Counter[str] = Counter()
    by_pattern: Counter[str] = Counter()
    hits = 0
    for path in tracked(root, args.paths):
        for n, found, text in scan(root, path, rules):
            hits += 1
            by_area[area(path)] += 1
            by_pattern.update(found)
            if not args.quiet:
                print(f"{path}:{n}: {','.join(found)}: {text[:160]}")
    if args.summary or args.quiet:
        print(f"\n{hits} lines with hits")
        for name, count in by_pattern.most_common():
            print(f"  {count:5}  {name}")
        print()
        for name, count in by_area.most_common():
            print(f"  {count:5}  {name}")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
