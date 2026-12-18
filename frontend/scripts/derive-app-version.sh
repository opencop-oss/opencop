#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

# derive-app-version.sh
# Derives the appVersion: APP_VERSION when set, else the root package.json version.
# A version is X.Y.Z or X.Y.Z-<prerelease> (main carries X.Y.0-dev, a release branch X.Y.Z;
# scripts/check-versions.mjs holds both to their branch).
# Output: version string on stdout, or nothing when unset. Warnings go to stderr.
# Arguments are ignored (callers once passed the branch name).
#
# Test seams: DERIVE_APP_VERSION_PACKAGE_JSON reads another package.json, and
# DERIVE_APP_VERSION_WITHOUT_NODE=1 takes the path used where Node is not installed
# (the CI image job builds on docker:cli).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
package_json="${DERIVE_APP_VERSION_PACKAGE_JSON:-${SCRIPT_DIR}/../package.json}"
# The same pattern as VERSION in scripts/app-version.mjs; scripts/app-version.test.mjs holds the two together.
version_pattern='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'

# The top-level "version" of a pretty-printed package.json. With Node, parsed; without it,
# the least-indented "version" key, which in pretty-printed JSON is the top-level one.
read_package_version() {
  if [[ -z "${DERIVE_APP_VERSION_WITHOUT_NODE:-}" ]] && command -v node >/dev/null 2>&1; then
    node -e 'const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).version; process.stdout.write(typeof v === "string" ? v : "")' "$1"
  else
    awk '
      /^[ \t]*"version"[ \t]*:[ \t]*"[^"]*"/ {
        indent = match($0, /[^ \t]/) - 1
        if (found == 0 || indent < best_indent) {
          found = 1; best_indent = indent
          value = $0
          sub(/^[ \t]*"version"[ \t]*:[ \t]*"/, "", value)
          sub(/".*$/, "", value)
        }
      }
      END { if (found) printf "%s", value }
    ' "$1"
  fi
}

app_version="${APP_VERSION:-}"

if [[ -n "${app_version}" ]]; then
  if [[ "${app_version}" =~ ${version_pattern} ]]; then
    echo "${app_version}"
  else
    echo "WARNING: APP_VERSION='${app_version}' is not X.Y.Z or X.Y.Z-<prerelease>; appVersion will be UNSET (no package.json fallback)" >&2
  fi
  exit 0
fi

package_version="$(read_package_version "${package_json}" 2>/dev/null || true)"
if [[ "${package_version}" =~ ${version_pattern} ]]; then
  echo "${package_version}"
else
  echo "WARNING: ${package_json} version '${package_version}' is not X.Y.Z or X.Y.Z-<prerelease>; appVersion will be UNSET" >&2
fi
exit 0
