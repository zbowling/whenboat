#!/usr/bin/env bash
# Fails when a commit or the pull request text carries AI attribution: an
# assistant as author or co-author, a session trailer, or a "Generated with"
# line. Naming an assistant in ordinary prose passes.
#
#   .github/scripts/no-ai-check.sh [BASE [HEAD]]   (default origin/main HEAD)
#
# PR_TITLE and PR_BODY hold the pull request text, and CI sets them.
set -euo pipefail

base=${1:-origin/main}
head=${2:-HEAD}

email='noreply@anthropic\.com|cursoragent@cursor\.com|copilot@users\.noreply\.github\.com|copilot-swe-agent'
name='(claude|chatgpt|codex|copilot|cursor|gemini|devin|aider)'
# The name must end the line or meet an address or a model name, so a person
# whose first name matches can still be a co-author.
text="noreply@anthropic\.com"
text+="|^[[:space:]]*co-authored-by:.*($email)"
text+="|^[[:space:]]*co-authored-by:[[:space:]]*$name([[:space:]]+(code|opus|sonnet|haiku|fable|agent)[^<]*)?[[:space:]]*(<|\$)"
text+="|^[[:space:]]*claude-session:"
text+="|generated (with|by|using) [[*_\`]*$name"
text+="|claude\.ai/code/session"

failed=0

check_text() { # label, text
  local hits
  if hits=$(grep -niE -- "$text" <<<"$2"); then
    echo "AI attribution in $1:"
    sed 's/^/  line /' <<<"$hits"
    failed=1
  fi
}

# git filters the range, so a long branch costs three log calls.
search() { git log -E -i --format=%H "$@" "$base..$head"; }

messages=$(search --grep="$text")
for commit in $messages; do
  check_text "commit $(git log -1 --format='%h (%s)' "$commit")" \
    "$(git log -1 --format=%B "$commit")"
done

authors=$(search --author="$email")
committers=$(search --committer="$email")
for commit in $(sort -u <<<"$authors"$'\n'"$committers"); do
  git log -1 --format='AI author or committer on commit %h (%s):%n  %an <%ae>, committed by %cn <%ce>' "$commit"
  failed=1
done

check_text "the pull request title" "${PR_TITLE:-}"
# Cursor Bugbot writes a summary into the description, and it can quote the
# patterns above when a change is about them. The rest is still checked.
body=$(sed '/<!-- CURSOR_SUMMARY -->/,/<!-- \/CURSOR_SUMMARY -->/d' <<<"${PR_BODY:-}")
check_text "the pull request description" "$body"

if [ "$failed" -ne 0 ]; then
  echo "Remove the lines above, amend or rebase the commits, and push again."
  exit 1
fi
echo "No AI attribution found."
