#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Prunes the lockfile of a tree the private paths were already removed from, so it names no
# private workspace, link or dependency only a private workspace used.
#
#   bash scripts/prune-public-lockfile.sh <tree>
#
# The public-tree CI job runs it on its copy, and the public source export runs the copy's own
# script on the export (`bash <copy>/scripts/prune-public-lockfile.sh <copy>`), so the two
# prune alike. Everything goes through <tree>: the script reads <tree>/package.json, the
# workspace package.json files, <tree>/.npmrc and <tree>/package-lock.json, and rewrites only
# <tree>/package-lock.json. It removes no path and reads no source policy.
#
# 1. `npm install --package-lock-only --offline --ignore-scripts` in <tree>: npm drops the
#    workspaces the tree no longer has, their links and the dependencies only they used. No
#    network and no cache are needed, because the prune only removes; the tree is never
#    regenerated from scratch, which would float every range.
# 2. A guard compares the lockfile before and after: the top-level fields must be unchanged,
#    and every entry of `packages` that remains must be unchanged, so a future npm cannot
#    slip a re-resolution through. The removed keys go to stdout.
#
# Exits 0 only when the prune succeeded and removed entries alone; otherwise it puts the
# original lockfile back and exits non-zero. node, npm, mktemp, cp and rm come from PATH; npm
# settings (cache, offline, userconfig) are the caller's.
set -euo pipefail

if [[ $# -ne 1 ]]; then
    echo "usage: bash scripts/prune-public-lockfile.sh <tree>" >&2
    exit 2
fi
tree="$1"
lockfile="$tree/package-lock.json"
if [[ ! -f "$tree/package.json" || ! -f "$lockfile" ]]; then
    echo "prune-public-lockfile: $tree has no package.json and package-lock.json" >&2
    exit 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp "$lockfile" "$work/before.json"

restore() {
    cp "$work/before.json" "$lockfile"
}

# npm's own output goes to stderr: stdout carries only the removed keys.
if ! (cd "$tree" && npm install --package-lock-only --offline --ignore-scripts --no-audit --no-fund 1>&2); then
    restore
    echo "prune-public-lockfile: npm could not prune $lockfile offline; the lockfile is unchanged" >&2
    exit 1
fi

# The guard, inline (a here-document would need a temp file of its own): the prune may only
# remove entries of `packages`, with no top-level field changed, no entry added and none
# changed. It prints the removed keys.
if ! node -e '
const { readFileSync } = require("node:fs");
const [before, after] = process.argv.slice(1).map((file) => JSON.parse(readFileSync(file, "utf8")));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => key !== "packages");
const changedFields = fields.filter((key) => !same(before[key], after[key]));
const was = before.packages ?? {};
const now = after.packages ?? {};
const removed = Object.keys(was).filter((key) => !(key in now));
const added = Object.keys(now).filter((key) => !(key in was));
const changed = Object.keys(now).filter((key) => key in was && !same(was[key], now[key]));
if (changedFields.length > 0 || added.length > 0 || changed.length > 0) {
    console.error(
        "prune-public-lockfile: the prune may only remove entries, but it " +
            `changed the top-level fields ${JSON.stringify(changedFields)}, ` +
            `added ${JSON.stringify(added)} and changed ${JSON.stringify(changed)}`,
    );
    process.exit(1);
}
for (const key of removed) console.log(key);
console.error(`prune-public-lockfile: removed ${removed.length} entr${removed.length === 1 ? "y" : "ies"}`);
' -- "$work/before.json" "$lockfile"; then
    restore
    echo "prune-public-lockfile: the lockfile is unchanged" >&2
    exit 1
fi
