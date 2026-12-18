#!/bin/sh
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Tests the web container's plugin index step (docker/plugin-index.sh and its jq rules) in the
# web image's runtime base (Debian slim, its dash /bin/sh, jq), with no Node:
#
#   1. every case in scripts/plugin-build/plugin-index.vectors.json gives the expected index
#      through docker/plugin-index.jq — the cases the dev server's rules pass too;
#   2. the fixture tree in scripts/plugin-build/plugin-index.tree.json, written to disk and read
#      by the script as the web server's user, gives the expected index document — the tree the
#      dev server's folder reading passes too;
#   3. the script logs each refusal and warning, starts healthy with no folder, survives a
#      failure of its own rules, and --check-only exits as documented.
#
# Run from opencop-web/ as root (it creates files only root can read):
#   docker run --rm -v "$PWD:/src:ro" -w /src debian:trixie-slim sh -c \
#     'apt-get update -qq && apt-get install -y -qq --no-install-recommends jq && sh docker/plugin-index-test.sh'
set -eu

SRC=$(pwd)
RULES="$SRC/docker/plugin-index.jq"
VECTORS="$SRC/scripts/plugin-build/plugin-index.vectors.json"
TREE="$SRC/scripts/plugin-build/plugin-index.tree.json"
failures=0
pass() { printf 'ok   %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; failures=$((failures + 1)); }
check() { # name command... (the command's own output is dropped)
    name=$1
    shift
    if "$@" >/dev/null 2>&1; then pass "$name"; else fail "$name"; fi
}

# 1. The shared cases.
count=$(jq 'length' "$VECTORS")
i=0
while [ "$i" -lt "$count" ]; do
    name=$(jq -r ".[$i].name" "$VECTORS")
    actual=$(jq -c ".[$i].input.candidates" "$VECTORS" | jq -c '.[]' | jq -s -c \
        --arg hostVersion "$(jq -r ".[$i].input.hostVersion" "$VECTORS")" \
        --argjson bundled "$(jq -c ".[$i].input.bundled" "$VECTORS")" \
        --argjson order "$(jq -c ".[$i].input.order" "$VECTORS")" \
        --arg externalUrl "$(jq -r ".[$i].input.externalUrl" "$VECTORS")" \
        -f "$RULES") || actual='"the rules failed"'
    if jq -e --argjson actual "$actual" ".[$i].expected == \$actual" "$VECTORS" >/dev/null; then
        pass "rules: $name"
    else
        fail "rules: $name"
        printf '     expected %s\n     actual   %s\n' "$(jq -c ".[$i].expected" "$VECTORS")" "$actual"
    fi
    i=$((i + 1))
done

# 2. The shared fixture tree, as the web server's user.
WORK=$(mktemp -d)
WEB="$WORK/web"
EXTERNAL="$WEB/plugins/external"
INDEX="$WORK/data/index.json"
mkdir -p "$EXTERNAL" "$WORK/data"
jq '.builtIndex' "$TREE" >"$WEB/plugins/index.json"
jq -r '.external.files | keys[]' "$TREE" | while IFS= read -r file; do
    mkdir -p "$(dirname "$EXTERNAL/$file")"
    jq -j --arg file "$file" '.external.files[$file] | if type == "string" then . else tojson end' \
        "$TREE" >"$EXTERNAL/$file"
done
jq -r '.external.symlinks | to_entries[] | "\(.key)\t\(.value)"' "$TREE" | while IFS="$(printf '\t')" read -r link target; do
    ln -s "$target" "$EXTERNAL/$link"
done
chown -R nobody "$WORK/data"
chmod -R a+rX "$WORK"
jq -r '.external.unreadable[]' "$TREE" | while IFS= read -r file; do chmod 600 "$EXTERNAL/$file"; done

run() { # as the web server's user; extra environment first, then the script's arguments
    su nobody -s /bin/sh -c "OPENCOP_WEB_ROOT='$WEB' OPENCOP_PLUGINS_INDEX='$INDEX' \
        OPENCOP_PLUGINS_RULES='${RULES_OVERRIDE:-$RULES}' sh '$SRC/docker/plugin-index.sh' $*"
}

log=$(run true 2>&1) || fail "script: exits 0 with refusals"
if jq -e --slurpfile tree "$TREE" '. == $tree[0].expected' "$INDEX" >/dev/null; then
    pass "tree: the expected index document"
else
    fail "tree: the expected index document"
    printf '     expected %s\n     actual   %s\n' "$(jq -c '.expected' "$TREE")" "$(jq -c . "$INDEX")"
fi
refusals=$(jq '[.expected.plugins[] | select(.refused)] | length' "$TREE")
check "script: one log line per refusal" \
    [ "$(printf '%s\n' "$log" | grep -c '^opencop-web-plugins: .*refused')" = "$refusals" ]
check "script: an unknown id in the order warns once" \
    [ "$(printf '%s\n' "$log" | grep -c 'plugin order names acme.gone')" = 1 ]
check "script: one line names every loaded plugin as id@version" \
    [ "$(printf '%s\n' "$log" | grep -c '^opencop-web-plugins: index written: 2 plugin(s) to load: acme.linked@1.0.0, acme.good@1.0.0$')" = 1 ]
if run --check-only >/dev/null 2>&1; then fail "script: --check-only exits 1 on a refusal"; else pass "script: --check-only exits 1 on a refusal"; fi

# 3. The script's own behaviour.
echo '{}' >"$WEB/enablements.json"
chmod a+r "$WEB/enablements.json"
log=$(run true 2>&1)
check "script: a leftover enablements file warns" \
    sh -c 'printf "%s\n" "$1" | grep -q "enablements.json is ignored"' sh "$log"
check "script: the enablements warning is in the index" \
    jq -e '.warnings[0] | test("enablements.json is ignored")' "$INDEX"
rm -f "$WEB/enablements.json"

printf 'not jq (\n' >"$WORK/broken-rules.jq"
chmod a+r "$WORK/broken-rules.jq"
rm -f "$INDEX"
log=$(RULES_OVERRIDE="$WORK/broken-rules.jq" run 'echo started' 2>/dev/null) || log="exit $?"
check "script: a failure of its rules still runs the command" [ "$log" = started ]
check "script: a failure of its rules loads no plugin" \
    [ "$(jq -c '[.plugins[].id]' "$INDEX")" = '[]' ]
check "script: a failure of its rules is a warning" \
    jq -e '.warnings | any(test("plugin rules failed"))' "$INDEX"
if (RULES_OVERRIDE="$WORK/broken-rules.jq" run --check-only) >/dev/null 2>&1; then
    fail "script: --check-only exits 1 when its rules fail"
else
    pass "script: --check-only exits 1 when its rules fail"
fi

rm -rf "$EXTERNAL"
mkdir -m 700 "$EXTERNAL"
log=$(run true 2>&1)
check "script: a folder it cannot read warns" \
    sh -c 'printf "%s\n" "$1" | grep -q "external cannot be read by the web server"' sh "$log"
if run --check-only >/dev/null 2>&1; then
    fail "script: --check-only exits 1 on a folder it cannot read"
else
    pass "script: --check-only exits 1 on a folder it cannot read"
fi

rm -rf "$EXTERNAL"
mkdir -p "$EXTERNAL/lost+found"
chmod 700 "$EXTERNAL/lost+found"
rm -f "$INDEX"
run true >/dev/null 2>&1 && [ "$(jq -c '[.plugins[].id]' "$INDEX")" = '[]' ] \
    && pass "script: lost+found is not a plugin" || fail "script: lost+found is not a plugin"
if run --check-only >/dev/null 2>&1; then
    pass "script: --check-only exits 0 with nothing refused"
else
    fail "script: --check-only exits 0 with nothing refused"
fi

rm -rf "$EXTERNAL"
mkdir -p "$EXTERNAL"
printf 'not unpacked\n' >"$EXTERNAL/acme-only-1.0.0.tgz"
chmod -R a+rX "$EXTERNAL"
rm -f "$INDEX"
log=$(run 'echo started' 2>&1)
check "script: an archive alone warns and still starts" \
    sh -c 'printf "%s\n" "$1" | grep -q "^opencop-web-plugins: acme-only-1.0.0.tgz is not loaded: unpack it" \
        && printf "%s\n" "$1" | grep -q "^started$"' sh "$log"
check "script: an archive alone loads no plugin" \
    [ "$(jq -c '[.plugins[].id]' "$INDEX")" = '[]' ]
if run --check-only >/dev/null 2>&1; then
    pass "script: --check-only exits 0 on an archive"
else
    fail "script: --check-only exits 0 on an archive"
fi

rm -rf "$EXTERNAL"
rm -f "$INDEX"
run true >/dev/null 2>&1 && [ "$(jq -c '[.plugins[].id]' "$INDEX")" = '[]' ] \
    && pass "script: no external folder is a healthy start" || fail "script: no external folder is a healthy start"
[ "$(run 'echo started' 2>/dev/null)" = started ] && pass "script: runs its command" || fail "script: runs its command"

mkdir -p "$EXTERNAL/good/dist"
jq '.external.files["good/package.json"]' "$TREE" >"$EXTERNAL/good/package.json"
printf 'export default {};\n' >"$EXTERNAL/good/dist/index.js"
chmod -R a+rX "$EXTERNAL"
rm -f "$WEB/plugins/index.json" "$INDEX"
log=$(run true 2>&1)
check "script: no host index says no plugin can be checked" \
    sh -c 'printf "%s\n" "$1" | grep -q "^opencop-web-plugins: no host version in .*; no external plugin can be checked$"' sh "$log"
check "script: no host index refuses every external plugin" \
    jq -e '[.plugins[] | select(.refused | not)] == [] and (.plugins[0].reason | test("version is unknown"))' "$INDEX"

rm -rf "$WORK"
[ "$failures" = 0 ] && echo "plugin index: all checks passed" || { echo "plugin index: $failures check(s) failed"; exit 1; }
