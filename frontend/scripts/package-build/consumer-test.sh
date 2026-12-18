#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Builds one of this repository's plugins the way docs/public/plugins/README.md tells an outside
# author to, step by step, outside any git repository and against the release tarballs.
#
#   scripts/package-build/consumer-test.sh <plugin-folder> <tarball-dir> <work-dir>
#
# <work-dir> must not be inside a git repository, so nothing of this checkout (its node_modules,
# its .npmrc, its package.json) can reach the build. In it, as the guide lays them out:
# opencop-<version>/ holds the tarballs that `npm run pack:packages` wrote (guide step 1), and
# <plugin-folder>/ is the plugin folder as the repository holds it (src/, README, terms file),
# with package.json, tsconfig.json, vite.config.ts and .npmrc written by
# scripts/package-build/author-project.ts from the guide's own code blocks and dependency rules
# (step 2). Then, in the guide's order: npm install, which runs
# the Chakra typegen postinstall; the translation key types, tests, translation checks and the
# guide's type check (step 5); vite build and opencop-plugin check (steps 4 and 5); npm pack
# (step 6). The lockfile gate runs on the install's result, and the packed package.json must keep
# the plugin's terms field.
#
# An author's tarballs, and the package.json the guide has them write, carry the version the
# checkout commits in its root package.json. A build that sets APP_VERSION packs the tarballs at
# that version instead. Then, and only then, one step runs that no author runs: before npm install, the package.json's @opencop/* tarball paths
# and peers, and the plugin's own version, are pointed at APP_VERSION
# (`author-project.ts retarget`).
set -euo pipefail

plugin="${1:?usage: consumer-test.sh <plugin-folder> <tarball-dir> <work-dir>}"
tarballs="$(cd "${2:?tarball dir}" && pwd)"
work="${3:?work dir}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

mkdir -p "$work"
work="$(cd "$work" && pwd)"
if git -C "$work" rev-parse --show-toplevel >/dev/null 2>&1; then
    echo "consumer-test: $work is inside a git repository; an outside author's build is not" >&2
    exit 2
fi

version="$(tar -xzOf "$(ls "$tarballs"/opencop-contributions-*.tgz | head -1)" package/package.json |
    node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0, "utf8")).version)')"
committed="$(node -e 'process.stdout.write(require(process.argv[1]).version)' "$root/package.json")"
if [ "$version" != "${APP_VERSION:-$committed}" ]; then
    echo "consumer-test: the tarballs carry $version, not ${APP_VERSION:-$committed} (APP_VERSION, else the committed version)" >&2
    exit 1
fi
release="$work/opencop-$version"
project="$work/$plugin"
rm -rf "$release" "$project"
mkdir -p "$release" "$project"
cp "$tarballs"/*.tgz "$release/"
cp -R "$root/plugins/$plugin/." "$project/"
# A *.browser.test.ts needs a real browser (canvas, font metrics); the repository runs those in
# its own browser suite, and they are not part of a plugin an outside author builds.
find "$project/src" -name "*.browser.test.*" -delete

echo "consumer-test: $plugin — step 2, the project files from the guide (built for OpenCOP $version)"
node "$root/scripts/package-build/author-project.ts" write "$project" "$release"
if [ "$version" != "$committed" ]; then
    echo "consumer-test: $plugin — CI step, not an author step: the tarballs carry APP_VERSION $version, so the package.json's @opencop/* paths and peers move from $committed to it"
    node "$root/scripts/package-build/author-project.ts" retarget "$project" "$version"
fi
cat "$project/package.json"
typecheck="$(node "$root/scripts/package-build/author-project.ts" block typecheck)"

cd "$project"
echo "consumer-test: $plugin — npm install"
npm install --no-audit --no-fund
node "$root/scripts/check-npm-lock-policy.js" --allow-local-opencop-tarballs --lockfile "$project/package-lock.json"
echo "consumer-test: $plugin — step 5, translation key types"
npx opencop-translations --types --out src/i18n/i18next.d.ts
echo "consumer-test: $plugin — step 5, tests"
npx vitest run
echo "consumer-test: $plugin — step 5, translations"
npx opencop-translations --check keys --check completeness
echo "consumer-test: $plugin — step 5, type check: $typecheck"
bash -c "$typecheck"
echo "consumer-test: $plugin — step 4, build"
npx vite build
echo "consumer-test: $plugin — step 5, dependencies"
npx opencop-plugin check
echo "consumer-test: $plugin — step 6, pack"
tarball="$(npm pack | tail -n 1)"
# The package.json written above carries the plugin's terms field; the tarball must keep it.
mkdir -p packed
tar -xzf "$tarball" -C packed package/package.json
if [ "$(npm --prefix packed/package pkg get license)" != "$(npm --prefix "$root/plugins/$plugin" pkg get license)" ]; then
    echo "consumer-test: $plugin — the tarball's package.json lost the plugin's terms field" >&2
    exit 1
fi
rm -rf packed
echo "consumer-test: $plugin — passed ($project)"
