#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

# Keep the historical image tag as a backward-compatible default.
OPENCOP_IMAGE_TAG="${OPENCOP_IMAGE_TAG:-0.2.0-SNAPSHOT}"
BUILD_MODE="${BUILD_MODE:-default}"

# Allow callers to override the buildx invocation.
DOCKER_BUILDX="${DOCKER_BUILDX:-docker buildx}"

CACHE_FLAG=""        # set to --no-cache by --clean / --no-cache
PROGRESS_FLAG=""     # set by --progress=... or by CI default
PULL_FLAG=""         # set to --pull by CI default
EXTRA_ARGS=()        # any other args forwarded to docker buildx build

usage() {
  cat <<EOF
Usage:
  $0 [--clean|--no-cache] [--progress=auto|plain|tty|rawjson] [extra docker buildx args...]

Builds opencop-web:\$OPENCOP_IMAGE_TAG using docker/Dockerfile from this directory.
Thin wrapper around \`docker buildx build --load\`.

Environment overrides:
  OPENCOP_IMAGE_TAG   Image tag (backward-compatible default: 0.2.0-SNAPSHOT)
  BUILD_MODE          Vite mode -> .env.<mode> (default: default)
  APP_VERSION         Explicit app version stamp (X.Y.Z or X.Y.Z-<prerelease>).
                      If unset, the root package.json version is used.
  BUILD_NODE_OPTIONS  NODE_OPTIONS for the builder stage
                      (e.g. --max-old-space-size=6144 for OOM workaround)
  DOCKER_BUILDX       Override buildx invocation (default: "docker buildx")
  COMPLIANCE_TOOLS_IMAGE
                      Compliance toolkit image that adds /licenses (LICENSE,
                      source offer, SBOM, third-party notices). CI sets it;
                      images built without it must not be pushed.
  THIRD_PARTY_NOTICES_DIR
                      Required with COMPLIANCE_TOOLS_IMAGE: the license audit's
                      notices folder, holding third-party-notices.txt and
                      bundle-packages.spdx.json
  SKIP_AUDIT_NOTICES  true builds /licenses without that folder: the SBOM
                      leaves out the bundled npm packages and
                      THIRD-PARTY-NOTICES.txt lists only what the image's own
                      files carry. Only for internal images: main's, and a
                      release line's scheduled builds.
  CI                  When set, defaults --progress=plain for stable build logs
                      and adds --pull, so a runner never builds on a stale
                      cached base image

Options:
  --clean, --no-cache         Pass --no-cache to docker buildx build.
  --progress=MODE             Forward BuildKit progress mode (auto|plain|tty|rawjson).
  --help, -h                  Print this help.

Examples:
  # Default build
  $0

  # Verbose / debug build
  $0 --progress=plain

  # No-cache build
  $0 --clean

  # OOM workaround
  BUILD_NODE_OPTIONS=--max-old-space-size=6144 $0

  # Custom tag and mode
  OPENCOP_IMAGE_TAG=my-branch BUILD_MODE=development $0

  # Stamp another appVersion into image metadata and index.html
  APP_VERSION=0.0.0 $0
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h)
      usage
      exit 0
      ;;
    --clean|--no-cache)
      CACHE_FLAG="--no-cache"
      shift
      ;;
    --progress=*)
      PROGRESS_FLAG="$1"
      shift
      ;;
    --progress)
      echo "ERROR: --progress requires =MODE form (e.g. --progress=plain)" >&2
      exit 1
      ;;
    *)
      EXTRA_ARGS+=("$1")
      shift
      ;;
  esac
done

# CI default: stable plain text logs unless the caller already set --progress.
if [[ -z "$PROGRESS_FLAG" && -n "${CI:-}" ]]; then
  PROGRESS_FLAG="--progress=plain"
fi
# CI default: re-check base image tags, so a runner never builds on a stale cached base.
if [[ -n "${CI:-}" ]]; then
  PULL_FLAG="--pull"
fi

BUILD_GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
BUILD_REVISION="$(git rev-parse HEAD 2>/dev/null || echo "")"
BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")"
if [[ "${BUILD_BRANCH}" == "HEAD" || -z "${BUILD_BRANCH}" ]]; then
  BUILD_BRANCH="${CI_COMMIT_BRANCH:-}"
  [[ -n "${BUILD_BRANCH}" ]] && echo ">>> Branch      : ${BUILD_BRANCH} (from CI_COMMIT_BRANCH)"
fi
APP_VERSION_RESOLVED="$(APP_VERSION="${APP_VERSION:-}" scripts/derive-app-version.sh)"
BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

if [[ -z "${APP_VERSION_RESOLVED}" ]]; then
  echo ">>> WARNING: appVersion is UNSET (package.json carries no valid version). Set APP_VERSION=X.Y.Z to stamp a version." >&2
fi

EXTRA_BUILD_ARGS=()
if [[ -n "${BUILD_NODE_OPTIONS:-}" ]]; then
  EXTRA_BUILD_ARGS+=(--build-arg "BUILD_NODE_OPTIONS=${BUILD_NODE_OPTIONS}")
fi

# CI passes a compliance toolkit image so the build adds /licenses. Without it
# the image has none and must not be pushed.
case "${SKIP_AUDIT_NOTICES:-}" in
  "" | true | false) ;;
  *)
    echo "ERROR: SKIP_AUDIT_NOTICES must be true, false or empty; got '${SKIP_AUDIT_NOTICES}'" >&2
    exit 1
    ;;
esac
if [[ -n "${COMPLIANCE_TOOLS_IMAGE:-}" ]]; then
  EXTRA_BUILD_ARGS+=(
    --build-arg "COMPLIANCE_TOOLS_IMAGE=${COMPLIANCE_TOOLS_IMAGE}"
    --build-arg FINAL_STAGE=runtime-licensed
  )
  if [[ "${SKIP_AUDIT_NOTICES:-}" != true ]]; then
    THIRD_PARTY_NOTICES_DIR="${THIRD_PARTY_NOTICES_DIR:-}"
    for notices_file in third-party-notices.txt bundle-packages.spdx.json; do
      if [[ -z "${THIRD_PARTY_NOTICES_DIR}" || ! -s "${THIRD_PARTY_NOTICES_DIR}/${notices_file}" ]]; then
        echo "ERROR: COMPLIANCE_TOOLS_IMAGE needs THIRD_PARTY_NOTICES_DIR, the license audit's notices folder holding ${notices_file}" >&2
        exit 1
      fi
    done
    EXTRA_BUILD_ARGS+=(--build-context "third-party-notices=${THIRD_PARTY_NOTICES_DIR}")
  fi
fi

BUILD_METADATA_ARGS=(
  --build-arg "APP_VERSION=${APP_VERSION_RESOLVED}"
  --build-arg "BUILD_REVISION=${BUILD_REVISION}"
  --build-arg "BUILD_BRANCH=${BUILD_BRANCH}"
  --build-arg "BUILD_DATE=${BUILD_DATE}"
)

# Label strategy: image TAGS are the primary identity surface; these labels are
# supplementary, retag-proof provenance, stamped here because CI and on-host
# builds both route through this script. Docker cannot remove labels inherited
# from a base image (only override them key-by-key), and the ecosystem norm is
# to tolerate them, so `docker inspect` may also show base-image labels. Known,
# accepted limitation:
# an OpenCOP-stamped key always overrides the inherited value, and OpenCOP
# emits version/branch labels only when the value exists (never empty strings).
LABEL_ARGS=()
if [[ -n "${APP_VERSION_RESOLVED}" ]]; then
  LABEL_ARGS+=(--label "org.opencontainers.image.version=${APP_VERSION_RESOLVED}")
fi
if [[ -n "${BUILD_BRANCH}" ]]; then
  LABEL_ARGS+=(--label "com.opencop.image.branch=${BUILD_BRANCH}")
fi

echo ">>> Building opencop-web:${OPENCOP_IMAGE_TAG} (mode=${BUILD_MODE}, sha=${BUILD_GIT_SHA})"
echo ">>> App Version : ${APP_VERSION_RESOLVED:-<unset>}"
echo ">>> Revision    : ${BUILD_REVISION:-<unset>}"
echo ">>> Branch      : ${BUILD_BRANCH:-<unset>}"
echo ">>> Build Date  : ${BUILD_DATE}"

# shellcheck disable=SC2086 # DOCKER_BUILDX may legitimately be "docker buildx"
$DOCKER_BUILDX build \
  ${CACHE_FLAG:+$CACHE_FLAG} \
  ${PROGRESS_FLAG:+$PROGRESS_FLAG} \
  ${PULL_FLAG:+$PULL_FLAG} \
  --build-arg "BUILD_MODE=${BUILD_MODE}" \
  --build-arg "BUILD_GIT_SHA=${BUILD_GIT_SHA}" \
  ${BUILD_METADATA_ARGS[@]+"${BUILD_METADATA_ARGS[@]}"} \
  ${EXTRA_BUILD_ARGS[@]+"${EXTRA_BUILD_ARGS[@]}"} \
  ${LABEL_ARGS[@]+"${LABEL_ARGS[@]}"} \
  -t "opencop-web:${OPENCOP_IMAGE_TAG}" \
  -f docker/Dockerfile \
  --load \
  ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"} \
  .

# The image ships no plugins: every plugin comes from the operator's folder, mounted at
# /usr/share/caddy/plugins/external. Checked here:
#   1. the web root's plugins/ folder holds only the host's index and the empty mount point;
#   2. that index names the version the image was built for, which every plugin is checked
#      against;
#   3. the plugins built from this same checkout (the Dockerfile's `plugins` target) load in it
#      with nothing refused, so the image accepts its own commit's plugins;
#   4. the real start-up step, run through the image's own entrypoint and user, writes the index.
IMAGE="opencop-web:${OPENCOP_IMAGE_TAG}"

PLUGIN_TREE="$(docker run --rm --entrypoint sh "$IMAGE" -c 'cd /usr/share/caddy && find plugins | LC_ALL=C sort' | paste -sd, -)"
if [[ "$PLUGIN_TREE" != "plugins,plugins/external,plugins/index.json" ]]; then
  echo ">>> ERROR: the image's /usr/share/caddy/plugins holds [${PLUGIN_TREE}]; it must hold only index.json and an empty external/" >&2
  exit 1
fi

# Read without Node or jq (the CI publish job has neither).
EXPECTED_HOST_VERSION="${APP_VERSION_RESOLVED:-$(sed -n 's/^    "version": *"\([^"]*\)".*/\1/p' package.json | head -n 1)}"
HOST_VERSION="$(docker run --rm --entrypoint jq "$IMAGE" -r '.hostVersion' /usr/share/caddy/plugins/index.json)"
if [[ "$HOST_VERSION" != "$EXPECTED_HOST_VERSION" ]]; then
  echo ">>> ERROR: the image's plugins/index.json says hostVersion [${HOST_VERSION}], want [${EXPECTED_HOST_VERSION}]" >&2
  exit 1
fi

# The plugin build reuses the image build's cached dependency stage, so the build arguments that
# stage reads are the same.
PLUGINS_OUT="$(mktemp -d)"
CHECK_CONTAINER=""
cleanup_plugin_check() {
  [[ -z "$CHECK_CONTAINER" ]] || docker rm -f "$CHECK_CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$PLUGINS_OUT"
}
trap cleanup_plugin_check EXIT
# shellcheck disable=SC2086 # DOCKER_BUILDX may legitimately be "docker buildx"
$DOCKER_BUILDX build \
  ${PROGRESS_FLAG:+$PROGRESS_FLAG} \
  --build-arg "BUILD_MODE=${BUILD_MODE}" \
  --build-arg "BUILD_GIT_SHA=${BUILD_GIT_SHA}" \
  --build-arg "APP_VERSION=${APP_VERSION_RESOLVED}" \
  ${BUILD_NODE_OPTIONS:+--build-arg "BUILD_NODE_OPTIONS=${BUILD_NODE_OPTIONS}"} \
  -f docker/Dockerfile \
  --target plugins \
  --output "type=local,dest=${PLUGINS_OUT}" \
  .
PLUGIN_COUNT="$(find "$PLUGINS_OUT" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')"

# Copied into a created container rather than bind-mounted: CI's Docker daemon (dind) cannot see
# this job's files, and a mount it cannot see is an empty folder, which passes.
with_plugins() { # runs the image with the built plugins in its external folder; args are its command
  CHECK_CONTAINER="$(docker create "$IMAGE" "$@")"
  docker cp "${PLUGINS_OUT}/." "${CHECK_CONTAINER}:/usr/share/caddy/plugins/external/"
  local status=0
  docker start -a "$CHECK_CONTAINER" || status=$?
  docker rm -f "$CHECK_CONTAINER" >/dev/null
  CHECK_CONTAINER=""
  return "$status"
}
if ! with_plugins --check-only; then
  echo ">>> ERROR: the image refuses plugins built from its own checkout (see the opencop-web-plugins lines above)" >&2
  exit 1
fi
LOADED="$(with_plugins jq -r '[.plugins[] | select(.refused | not)] | length' /data/opencop-web/plugins/index.json)"
if [[ "$PLUGIN_COUNT" == 0 || "$LOADED" != "$PLUGIN_COUNT" ]]; then
  echo ">>> ERROR: the image loaded ${LOADED} of the ${PLUGIN_COUNT} plugins built from its own checkout" >&2
  exit 1
fi

if ! docker run --rm "$IMAGE" sh -c 'test -s /data/opencop-web/plugins/index.json'; then
  echo ">>> ERROR: the image's start-up step did not write /data/opencop-web/plugins/index.json" >&2
  exit 1
fi
echo ">>> Image checked: no plugins inside, hostVersion ${HOST_VERSION}, accepts the ${PLUGIN_COUNT} plugins built from this checkout"
