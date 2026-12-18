#!/bin/sh
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# The web container's start-up step: write the plugin index the browser loads
# (/plugins/index.json) from an operator's read-only plugin folder, then run the given command
# (the web server). The image ships no plugins: every plugin it loads comes from that folder.
#
#   plugin-index.sh [--check-only] [command...]
#
# Each refusal and warning prints one line starting "opencop-web-plugins:". A refusal never
# stops the container: an empty, absent or partly refused folder is a healthy start, and if
# the rules themselves fail, the index lists no plugin and the command still runs.
# --check-only prints what the index would refuse, writes nothing, and exits 1 when anything
# is refused or the folder cannot be read (for a deployment to run against a new image before
# it replaces a container).
#
# The resolution rules are docker/plugin-index.jq's, held to the dev server's by
# scripts/plugin-build/plugin-index.vectors.json; this script's folder reading is held to the
# dev server's by scripts/plugin-build/plugin-index.tree.json (both through
# docker/plugin-index-test.sh).
set -eu

WEB_ROOT=${OPENCOP_WEB_ROOT:-/usr/share/caddy}
EXTERNAL_DIR=${OPENCOP_PLUGINS_EXTERNAL:-$WEB_ROOT/plugins/external}
INDEX_OUT=${OPENCOP_PLUGINS_INDEX:-/data/opencop-web/plugins/index.json}
RULES=${OPENCOP_PLUGINS_RULES:-/usr/local/share/opencop/plugin-index.jq}
ORDER_FILE=plugin-order.json
PREFIX="opencop-web-plugins:"

check_only=0
if [ "${1:-}" = "--check-only" ]; then
    check_only=1
    shift
fi
# Set when --check-only must fail on something that is not a refused plugin.
check_failed=0

say() { printf '%s %s\n' "$PREFIX" "$1" >&2; }

# Deployment warnings that come before the rules' own; each a JSON string, one per line.
warnings=""
warn() {
    warnings="$warnings$(jq -cn --arg text "$1" '$text')
"
}

# The host's version, which every external plugin is checked against: the host build writes it
# into its own plugin index (which lists no plugin, and is served as is when this step did not
# run). The rules take no bundled plugins here; the dev server's do.
host_index="$WEB_ROOT/plugins/index.json"
host_version=$(jq -r '.hostVersion | if type == "string" then . else "" end' "$host_index" 2>/dev/null || true)
[ -n "$host_version" ] || say "no host version in $host_index; no external plugin can be checked"
bundled='[]'

# An enablements file from an earlier release does nothing.
if [ -e "$WEB_ROOT/enablements.json" ]; then
    warn "$WEB_ROOT/enablements.json is ignored: every plugin in the plugin folder loads; remove a plugin's folder to leave it out"
fi

# Whether every file under a folder can be read, and every folder listed, by this user (the
# web server's).
all_readable() {
    find "$1" -type f -exec sh -c 'for file in "$@"; do [ -r "$file" ] || exit 1; done' sh {} + 2>/dev/null
}

# One JSON object per external folder: its name, whether every file is readable, and its
# package.json (null when missing or not a JSON object). Symbolic links are followed; dot
# folders (the glob skips them) and lost+found are not plugins. An archive at the top of the
# folder (a plugin the operator did not unpack) is never unpacked or served: it warns, and
# --check-only still passes, since an archive left beside its unpacked folder is harmless.
candidates=""
if [ -d "$EXTERNAL_DIR" ] && { [ ! -r "$EXTERNAL_DIR" ] || [ ! -x "$EXTERNAL_DIR" ]; }; then
    warn "$EXTERNAL_DIR cannot be read by the web server; no external plugin loads from it"
    check_failed=1
elif [ -d "$EXTERNAL_DIR" ]; then
    for file in "$EXTERNAL_DIR"/*; do
        { [ -e "$file" ] || [ -L "$file" ]; } && [ ! -d "$file" ] || continue
        name=$(basename "$file")
        case "$name" in
            *.tgz | *.tar.gz | *.tar | *.zip)
                warn "$name is not loaded: unpack it into its own folder, then remove the archive"
                ;;
        esac
    done
    for dir in "$EXTERNAL_DIR"/*/; do
        [ -d "$dir" ] || continue
        name=$(basename "$dir")
        [ "$name" = "lost+found" ] && continue
        readable=false
        all_readable "$dir" && readable=true
        pkg=null
        if [ -r "$dir/package.json" ] && jq -e 'type == "object"' "$dir/package.json" >/dev/null 2>&1; then
            pkg=$(jq -c . "$dir/package.json")
        fi
        candidates="$candidates$(jq -cn --arg dir "$name" --argjson readable "$readable" \
            --argjson pkg "$pkg" '{dir: $dir, readable: $readable, pkg: $pkg}')
"
    done
fi

# The operator's order file, at the top of the plugin folder.
order=null
file="$EXTERNAL_DIR/$ORDER_FILE"
if [ -e "$file" ] && [ ! -r "$file" ]; then
    warn "$file cannot be read by the web server; plugins load in id order"
elif [ -e "$file" ]; then
    if jq -e '.version == 1 and (.pluginOrder | type == "array") and all(.pluginOrder[]; type == "string")' \
        "$file" >/dev/null 2>&1; then
        order=$(jq -c '.pluginOrder' "$file")
    else
        warn "$file is not a valid plugin order (want {\"version\": 1, \"pluginOrder\": [ids]}); plugins load in id order"
    fi
fi

if ! result=$(printf '%s' "$candidates" | jq -s -c --arg hostVersion "$host_version" \
    --argjson bundled "$bundled" --argjson order "$order" --arg externalUrl "/plugins/external" \
    -f "$RULES"); then
    # A backstop: the rules refuse bad input rather than fail, so this is a defect in them.
    warn "the plugin rules failed on the external folder; no plugin is loaded"
    check_failed=1
    result=$(jq -cn --arg hostVersion "$host_version" \
        '{index: {version: 1, hostVersion: $hostVersion, plugins: []}, warnings: []}')
fi
all_warnings=$(printf '%s' "$warnings" | jq -s -c --argjson result "$result" '. + $result.warnings')
printf '%s' "$all_warnings" | jq -r '.[]' | while IFS= read -r line; do say "$line"; done

if [ "$check_only" = 1 ]; then
    refused=$(printf '%s' "$result" | jq '[.index.plugins[] | select(.refused)] | length')
    [ "$refused" = 0 ] && [ "$check_failed" = 0 ]
    exit $?
fi

mkdir -p "$(dirname "$INDEX_OUT")"
printf '%s' "$result" | jq --argjson warnings "$all_warnings" '.index + {warnings: $warnings}' \
    >"$INDEX_OUT.tmp"
mv "$INDEX_OUT.tmp" "$INDEX_OUT"
say "$(jq -r '[.plugins[] | select(.refused | not)]
    | "index written: \(length) plugin(s) to load\(if length > 0 then ": " else "" end)"
      + (map("\(.id)@\(.version // "unknown")") | join(", "))' "$INDEX_OUT")"

if [ $# -gt 0 ]; then
    exec "$@"
fi
