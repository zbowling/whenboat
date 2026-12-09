#!/usr/bin/env bash
# Code says what it does, not who decided it. No tracked file outside the docs
# may name the project's maintainer ("owner") or AI agents: decisions, open
# questions and to-dos belong in docs/ and in conversations, never in code,
# config, fixtures, data or studies (AGENTS.md, and rule 8 of "Keep it
# clean" in docs/release/open-source.md). Exits 1 and lists every hit.
#
#   .github/scripts/plain-words.sh
#
# Allowed: the docs (docs/, *.md), the agent instructions themselves
# (.agents/, AGENTS.md), license and notice texts, generated files, binaries,
# and the words in "User-Agent", Android's LocalLifecycleOwner and the
# ".agents/" path.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
self=".github/scripts/plain-words.sh"
skip='^(docs/|\.agents/)|\.md$|^(LICENSE|NOTICE)$|/assets/licenses/|worker-configuration\.d\.ts$|\.(png|jpe?g|gif|webp|ico|icns|pdf|deflate|zip|jar|ttf|otf|woff2?|caf|wav|m4a|mp3|keystore|p12|xcuserstate)$'
hits=$(
  { git ls-files; git ls-files --others --exclude-standard; } | sort -u |
    grep -v -E "$skip" | grep -v -x -F "$self" |
    while IFS= read -r f; do [ -f "$f" ] && printf '%s\0' "$f"; done |
    xargs -0 grep -n -I -i -E 'owner|(^|[^a-z])agents?([^a-z]|$)' -- 2>/dev/null |
    grep -v -i -E 'user[- ]agent|LocalLifecycleOwner|\.agents/|AGENTS\.md' || true
)
if [ -n "$hits" ]; then
  echo "$hits"
  echo
  echo "These lines name the project's owner or AI agents. Say what the code does instead;"
  echo "decisions and open questions go in docs/ (docs/release/open-source.md, Keep it clean, rule 8)."
  exit 1
fi
echo "plain words: ok"
