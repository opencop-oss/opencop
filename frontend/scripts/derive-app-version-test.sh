#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

# derive-app-version-test.sh
# Vector table test for derive-app-version.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DERIVE_SCRIPT="${SCRIPT_DIR}/derive-app-version.sh"
FIXTURES="$(mktemp -d)"
trap 'rm -rf "${FIXTURES}"' EXIT

failed=0
total=0

# A pretty-printed package.json at <version>, with nested "version" keys as the real root has.
package_json() {
  local name="$1"
  local version="$2"
  local indent="${3:-    }"
  cat >"${FIXTURES}/${name}.json" <<EOF
{
${indent}"name": "fixture",
${indent}"private": true,
${indent}"version": "${version}",
${indent}"devEngines": {
${indent}${indent}"runtime": {
${indent}${indent}${indent}"name": "node",
${indent}${indent}${indent}"version": ">=22.23.5 <23"
${indent}${indent}}
${indent}}
}
EOF
  echo "${FIXTURES}/${name}.json"
}

DEV="$(package_json dev 0.7.0-dev)"
RELEASE="$(package_json release 0.7.0)"
INVALID="$(package_json invalid 0.7)"
TWO_SPACES="$(package_json two-spaces 0.8.0-dev "  ")"
TABS="$(package_json tabs 0.8.0-dev "$(printf '\t')")"
CRLF="$(package_json crlf 0.8.0-dev)"
awk '{ printf "%s\r\n", $0 }' "${CRLF}" >"${CRLF}.tmp" && mv "${CRLF}.tmp" "${CRLF}"

run_test() {
  local desc="$1"
  local expected="$2"
  local app_version="$3"
  local package="$4"
  local without_node="${5:-}"

  total=$((total + 1))
  local actual
  actual=$(APP_VERSION="${app_version}" DERIVE_APP_VERSION_PACKAGE_JSON="${package}" \
    DERIVE_APP_VERSION_WITHOUT_NODE="${without_node}" \
    "${DERIVE_SCRIPT}" "release/0.3.0-2026-07-02" 2>/dev/null || true)

  if [[ "${actual}" == "${expected}" ]]; then
    echo "PASS: ${desc}"
  else
    echo "FAIL: ${desc}"
    echo "      expected: '${expected}'"
    echo "      actual:   '${actual}'"
    failed=$((failed + 1))
  fi
}

# Vector table (input → expected stdout). Every run passes a release branch name, which the
# script ignores: the version comes from package.json now.
run_test "package.json 0.7.0-dev" "0.7.0-dev" "" "${DEV}"
run_test "package.json 0.7.0" "0.7.0" "" "${RELEASE}"
run_test "package.json 0.7 is not a version" "" "" "${INVALID}"
run_test "package.json missing" "" "" "${FIXTURES}/absent.json"
run_test "APP_VERSION='0.3.0' wins over package.json" "0.3.0" "0.3.0" "${DEV}"
run_test "APP_VERSION='0.8.0-rc.1' (prerelease)" "0.8.0-rc.1" "0.8.0-rc.1" "${DEV}"
# A release line's package.json keeps its X.Y.0-dev version; CI passes the patch it builds.
run_test "APP_VERSION='0.7.3' on a release line" "0.7.3" "0.7.3" "${DEV}"
run_test "APP_VERSION='0.3' is unset, no fallback" "" "0.3" "${DEV}"
run_test "APP_VERSION='v0.3.0' is unset, no fallback" "" "v0.3.0" "${DEV}"
run_test "without Node: package.json 0.7.0-dev" "0.7.0-dev" "" "${DEV}" 1
run_test "without Node: package.json 0.7.0" "0.7.0" "" "${RELEASE}" 1
run_test "without Node: two-space indent" "0.8.0-dev" "" "${TWO_SPACES}" 1
run_test "without Node: tab indent" "0.8.0-dev" "" "${TABS}" 1
run_test "without Node: CRLF line endings" "0.8.0-dev" "" "${CRLF}" 1
run_test "CRLF line endings" "0.8.0-dev" "" "${CRLF}"
run_test "without Node: package.json 0.7 is not a version" "" "" "${INVALID}" 1
run_test "without Node: APP_VERSION wins" "0.3.0" "0.3.0" "${DEV}" 1

# This repository's own package.json, read both ways, agrees with itself.
ROOT_PACKAGE="${SCRIPT_DIR}/../package.json"
ROOT_VERSION="$(node -p 'require(process.argv[1]).version' "${ROOT_PACKAGE}")"
run_test "this repository's package.json" "${ROOT_VERSION}" "" "${ROOT_PACKAGE}"
run_test "without Node: this repository's package.json" "${ROOT_VERSION}" "" "${ROOT_PACKAGE}" 1

echo ""
if [[ ${failed} -eq 0 ]]; then
  echo "ALL ${total} VECTORS PASS"
  exit 0
else
  echo "${failed} of ${total} vector(s) failed"
  exit 1
fi
