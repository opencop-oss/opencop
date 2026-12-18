#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

# Defaults
# opencop-base carries shared OpenCOP Maven artifacts. Rebuild it with
# --build-base after changing opencop-parent, sdk, a plugin module or the
# plugin bundle; service-only builds reuse opencop-base:${OPENCOP_BASE_TAG}.
BUILD_BASE=0
SEQUENTIAL=0
CACHE_ARGS=()
PROGRESS_ARGS=()
PULL_ARGS=()
MAX_JOBS=${MAX_JOBS:-5}  # you can override with env if you want
# How much of a failed parallel build's log to print. CI keeps nothing else, and BuildKit's failure
# summary alone takes about 20 lines after the failing step's last output.
FAILED_LOG_LINES=80
OPENCOP_IMAGE_TAG=${OPENCOP_IMAGE_TAG:-0.2.0-SNAPSHOT}
# The base image's tag. --build-base writes opencop-base:<tag> and every service
# build starts FROM it. Docker tags are global to the daemon, so two checkouts
# that build on one machine each pass their own tag;
# otherwise one checkout's --build-base changes the shared artifacts the
# other's next service build uses.
OPENCOP_BASE_TAG=${OPENCOP_BASE_TAG:-latest}
if [[ ! "${OPENCOP_BASE_TAG}" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "ERROR: OPENCOP_BASE_TAG='${OPENCOP_BASE_TAG}' is not a Docker tag" >&2
  exit 1
fi
BASE_IMAGE="opencop-base:${OPENCOP_BASE_TAG}"
# The base also installs the checkout's plugin modules and their bundle.
PLUGIN_INSTALL_ORDER=$(sh scripts/list-plugin-modules.sh . --with-bundle)
SHARED_MODULE_DIRS=(opencop-parent sdk ${PLUGIN_INSTALL_ORDER})
DEFAULT_MODULE_SPECS=(
  websocket:opencop-websocket
  core:opencop-core
  processor:opencop-processor
  connect:opencop-connect
)

MODULE_SPECS=()  # entries like "websocket:opencop-websocket"
BUILDX_CMD=()
START_TIME=$SECONDS
ARG_COUNT=$#
CORE_EDITION=restricted
LICENSE_ID=
LICENSE_PUBLIC_KEY=
CORE_OUTPUT=
CORE_STAGING_REF=
CORE_STAGING_DIR=

if [[ -n "${CI:-}" ]]; then
  PROGRESS_ARGS=(--progress=plain)
  PULL_ARGS=(--pull)
fi

usage() {
  local builder="${BASH_SOURCE[0]}"
  cat <<EOF
Usage:
  $builder [options] [module:image ...]

Purpose:
  Thin wrapper around docker buildx build --load for OpenCOP Java images.
  It can rebuild the opencop-base:\${OPENCOP_BASE_TAG} image, map module:image specs
  to service images, apply OPENCOP_IMAGE_TAG, and build multiple requested
  services in parallel by default.

Examples:
  # Build base + all services for development in parallel using Docker cache
  $builder --local-core

  # Build base image only
  $builder --build-base

  # Build the default set without Docker layer cache
  $builder --local-core --clean

  # Print stable BuildKit output for debugging
  $builder --local-core --progress=plain core:opencop-core

  # Build a single service using the current local opencop-base image
  $builder --local-core core:opencop-core

  # Build base + selected services in parallel
  $builder --local-core --build-base \\
    websocket:opencop-websocket \\
    core:opencop-core \\
    processor:opencop-processor \\
    connect:opencop-connect

  # Build base + selected services sequentially
  $builder --local-core --sequential --build-base \\
    websocket:opencop-websocket \\
    core:opencop-core

  # Build with a non-default image tag
  OPENCOP_IMAGE_TAG=my-tag $builder --local-core --build-base core:opencop-core

  # Build on a base image of this checkout's own, leaving opencop-base:latest alone
  OPENCOP_BASE_TAG=my-tag OPENCOP_IMAGE_TAG=my-tag $builder --local-core --build-base core:opencop-core

  # Stamp a release appVersion into image metadata and /v1/app-metadata
  APP_VERSION=0.0.0 $builder --local-core core:opencop-core

Notes:
  - with no args, builds ${BASE_IMAGE} plus: ${DEFAULT_MODULE_SPECS[*]}
  - module is the folder name (e.g. websocket)
  - image is the Docker image name prefix (e.g. opencop-websocket)
  - use --build-base after shared module changes: ${SHARED_MODULE_DIRS[*]}
  - service-only builds reuse the current local ${BASE_IMAGE} image, and
    fail when it recorded other plugin modules, versions or bundle than the
    checkout's; source edits inside a plugin module still need --build-base
  - Docker image tag defaults to OPENCOP_IMAGE_TAG=${OPENCOP_IMAGE_TAG}
  - --local-core selects an unrestricted development build explicitly.
  - the base image is opencop-base:\${OPENCOP_BASE_TAG}, default latest; service
    builds start FROM it (Dockerfile's OPENCOP_BASE_IMAGE build arg)
  - APP_VERSION=X.Y.Z stamps a release appVersion; otherwise release branches
    named release/v?X.Y.Z[-YYYY-MM-DD] are parsed conservatively
  - Multiple service builds run in parallel by default
  - Parallelism is limited by MAX_JOBS env (default: ${MAX_JOBS})
  - --sequential builds requested services one at a time
  - --progress=plain|auto|tty|rawjson passes through to docker buildx build
  - CI defaults to --progress=plain for stable logs
  - CI also refreshes base images, so a runner never builds on a stale cached
    one: the base image build passes --pull, and the Dockerfile's other
    registry bases are pulled before the service builds
  - --clean/--no-cache passes --no-cache to docker buildx build. This bypasses
    Docker layer cache and also gives the builds an empty BuildKit Maven
    repository cache, which replaces the old one, so Maven downloads every
    dependency again. It does not remove images or make service-only builds
    fresh after shared-module changes.
  - MAVEN_REPO_CACHE_DIR=/path keeps the Maven repository in that folder
    between runs, for CI jobs whose Docker daemon starts empty: the folder is
    copied into the BuildKit Maven cache before the builds and back out after
    them, without com/opencop. A cache problem only costs a cold build.
  - COMPLIANCE_TOOLS_IMAGE=image adds /licenses (LICENSE, source offer, SBOM,
    third-party notices) to the service images with that compliance toolkit
    image. CI sets it; images built without it must not be pushed.
  - THIRD_PARTY_NOTICES_DIR=/path is required with COMPLIANCE_TOOLS_IMAGE: the
    folder holding the license audit's third-party-notices.txt.
  - SKIP_AUDIT_NOTICES=true builds /licenses without the license audit's
    notices, so THIRD-PARTY-NOTICES.txt lists only what the image's own files
    carry, such as Debian copyright files. Only for internal images: main's,
    and a release line's scheduled builds.
EOF
}

# --- Arg parsing ---
if [[ ${ARG_COUNT} -eq 0 ]]; then
  BUILD_BASE=1
  MODULE_SPECS=("${DEFAULT_MODULE_SPECS[@]}")
fi

while [[ $# -gt 0 ]]; do
  case "$1" in
    --local-core)
      CORE_EDITION=development
      shift
      ;;
    --license-id)
      if [[ $# -lt 2 || -z "$2" || -n "$LICENSE_ID" || -n "${NTS_LICENSE_ID:-}" ]]; then
        echo "ERROR: --license-id requires one ID and cannot be combined with NTS_LICENSE_ID." >&2
        exit 1
      fi
      LICENSE_ID="$2"
      shift 2
      ;;
    --build-base)
      BUILD_BASE=1
      shift
      ;;
    --sequential)
      SEQUENTIAL=1
      shift
      ;;
    --clean|--no-cache)
      CACHE_ARGS=(--no-cache)
      shift
      ;;
    --progress=auto|--progress=plain|--progress=tty|--progress=rawjson)
      PROGRESS_ARGS=("$1")
      shift
      ;;
    --progress=*)
      echo "ERROR: unsupported progress mode: ${1#--progress=}" >&2
      echo "       expected one of: auto, plain, tty, rawjson" >&2
      usage
      exit 1
      ;;
    --progress)
      if [[ $# -lt 2 ]]; then
        echo "ERROR: --progress requires one of: auto, plain, tty, rawjson" >&2
        usage
        exit 1
      fi
      case "$2" in
        auto|plain|tty|rawjson)
          PROGRESS_ARGS=("--progress=$2")
          shift 2
          ;;
        *)
          echo "ERROR: unsupported progress mode: $2" >&2
          echo "       expected one of: auto, plain, tty, rawjson" >&2
          usage
          exit 1
          ;;
      esac
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    --*)
      echo "ERROR: unknown option: $1" >&2
      usage
      exit 1
      ;;
    -*)
      echo "ERROR: unknown option: $1" >&2
      usage
      exit 1
      ;;
    *)
      # Expect module:image
      MODULE_SPECS+=("$1")
      shift
      ;;
  esac
done

if [[ ${ARG_COUNT} -gt 0 && ${#MODULE_SPECS[@]} -eq 0 && "${BUILD_BASE}" -eq 0 ]]; then
  BUILD_BASE=1
  MODULE_SPECS=("${DEFAULT_MODULE_SPECS[@]}")
fi

image_repository_key() {
  local repository="$1"
  case "$repository" in
    docker.io/*|index.docker.io/*) repository="${repository#*/}" ;;
    */*)
      case "${repository%%/*}" in
        localhost|*.*|*[A-Z]*)
          printf '%s\n' "$repository"
          return
          ;;
      esac
      ;;
  esac
  # Docker resolves unqualified repositories through Docker Hub and adds library/ to bare names.
  if [[ "$repository" != */* ]]; then
    repository="library/$repository"
  fi
  printf 'docker.io/%s\n' "$repository"
}

core_repository_key=
for spec in ${MODULE_SPECS[@]+"${MODULE_SPECS[@]}"}; do
  module="${spec%%:*}"
  image="${spec#*:}"
  if [[ "$spec" != *:* || -z "$image" || "$image" == *:* || "$image" == *@* ]]; then
    echo "ERROR: expected module:image without a tag: $spec" >&2
    exit 1
  fi
  repository_key=$(image_repository_key "$image")
  if [[ "$module" = core ]]; then
    case "$repository_key" in
      docker.io/library/opencop-base|docker.io/library/opencop-connect|docker.io/library/opencop-processor|docker.io/library/opencop-websocket)
        echo "ERROR: Core cannot replace $image." >&2
        exit 1
        ;;
    esac
    if [[ -n "$CORE_OUTPUT" ]]; then
      echo "ERROR: build one Core assignment per invocation." >&2
      exit 1
    fi
    core_repository_key="$repository_key"
    CORE_OUTPUT="$image:$OPENCOP_IMAGE_TAG"
  elif [[ "$repository_key" = docker.io/library/opencop-core || "$repository_key" = docker.io/library/opencop-base ]]; then
    echo "ERROR: $module cannot replace $image." >&2
    exit 1
  fi
done

if [[ -z "$CORE_OUTPUT" || "$CORE_EDITION" = development ]]; then
  if [[ -n "$LICENSE_ID" ]]; then
    echo "ERROR: --license-id applies only to a licensed Core build." >&2
    exit 1
  fi
else
  for spec in "${MODULE_SPECS[@]}"; do
    if [[ "${spec%%:*}" != core && "$(image_repository_key "${spec#*:}")" = "$core_repository_key" ]]; then
      echo "ERROR: another service targets the licensed Core reference $CORE_OUTPUT." >&2
      exit 1
    fi
  done
  private_tools=core/src/nts-licensing/tools
  if [[ ! -f "$private_tools/image-build.sh" ]]; then
    echo "ERROR: This checkout lacks the private Core builder. Run ./docker-build.sh --local-core for development." >&2
    exit 1
  fi
  LICENSE_ID=${LICENSE_ID:-${NTS_LICENSE_ID:-}}
  site_id_file=${XDG_CONFIG_HOME:-${HOME:-}/.config}/opencop/license-id
  if [[ -z "$LICENSE_ID" && -f "$site_id_file" ]]; then
    LICENSE_ID=$(<"$site_id_file")
  fi
  if [[ -z "$LICENSE_ID" || "$LICENSE_ID" =~ ^[[:space:]] || "$LICENSE_ID" =~ [[:space:]]$ ||
    "$LICENSE_ID" == *$'\n'* || "$LICENSE_ID" == *$'\r'* ]]; then
    echo "ERROR: A licensed Core build requires a nonempty, single-line license ID from --license-id, NTS_LICENSE_ID, or $site_id_file." >&2
    echo "For development, use ./docker-build.sh --local-core." >&2
    exit 1
  fi
  source "$private_tools/image-build.sh"
  LICENSE_PUBLIC_KEY=$(encode_license_key core/src/nts-licensing/issuer-public.pem)
  LICENSE_ISSUER_FINGERPRINT=$(issuer_fingerprint "$LICENSE_PUBLIC_KEY")
  if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))'; then
    echo "ERROR: Python 3.9 or newer is required to verify a licensed Core build." >&2
    exit 1
  fi
fi

if ! [[ "${MAX_JOBS}" =~ ^[1-9][0-9]*$ ]]; then
  echo "ERROR: MAX_JOBS must be a positive integer, got '${MAX_JOBS}'" >&2
  exit 1
fi

# The checkout's plugin wiring, checked once before any build. A consuming service's image is
# labelled with the configured bundle as "<artifactId>@<version>,...".
BUNDLED_PLUGINS=$(sh scripts/check-plugin-wiring.sh checkout .)
IMAGE_PLUGINS=$(printf '%s\n' "${BUNDLED_PLUGINS}" | awk 'NF { printf "%s%s@%s", (n++ ? "," : ""), $1, $2 }')
CONSUMING_SERVICES=$(sh scripts/check-plugin-wiring.sh consumers)

find_buildx_command() {
  if docker buildx version >/dev/null 2>&1; then
    BUILDX_CMD=(docker buildx)
    return
  fi

  local candidate
  for candidate in \
    "${DOCKER_BUILDX:-}" \
    "${HOME:-}/.docker/cli-plugins/docker-buildx" \
    "/Applications/Docker.app/Contents/Resources/cli-plugins/docker-buildx" \
    "/usr/local/lib/docker/cli-plugins/docker-buildx" \
    "/usr/local/libexec/docker/cli-plugins/docker-buildx" \
    "/usr/lib/docker/cli-plugins/docker-buildx" \
    "/usr/libexec/docker/cli-plugins/docker-buildx"
  do
    if [[ -n "${candidate}" && -x "${candidate}" ]]; then
      BUILDX_CMD=("${candidate}")
      return
    fi
  done

  echo "ERROR: docker buildx is required for BuildKit cache mounts, but no buildx command was found." >&2
  echo "       Run 'docker buildx version' to verify Docker Buildx." >&2
  echo "       Make sure Docker Desktop or the Docker daemon is running and that the Buildx CLI plugin is installed." >&2
  echo "       If Buildx is installed in a nonstandard location, set DOCKER_BUILDX=/path/to/docker-buildx." >&2
  exit 1
}

find_buildx_command

print_build_context() {
  echo ">>> Docker build wrapper: docker buildx build --load"
  echo ">>> Image tag: ${OPENCOP_IMAGE_TAG}"
  echo ">>> Bundled plugins: ${IMAGE_PLUGINS:-none}"

  if [[ ${#CACHE_ARGS[@]} -gt 0 ]]; then
    echo ">>> Cache: Docker layer cache disabled (--no-cache); the Maven repository cache starts empty."
  else
    echo ">>> Cache: Docker layer cache enabled."
  fi

  if [[ ${#PROGRESS_ARGS[@]} -gt 0 ]]; then
    echo ">>> Progress: ${PROGRESS_ARGS[*]}"
  fi

  if [[ "${BUILD_BASE}" -eq 1 ]]; then
    if [[ ${#MODULE_SPECS[@]} -gt 0 ]]; then
      echo ">>> Base image: ${BASE_IMAGE} will be rebuilt before requested service builds."
    else
      echo ">>> Base image: ${BASE_IMAGE} will be rebuilt."
    fi
  elif [[ ${#MODULE_SPECS[@]} -gt 0 ]]; then
    echo ">>> Base image: service builds will reuse the current local ${BASE_IMAGE}."
    echo ">>> WARNING: Use --build-base after changes to ${SHARED_MODULE_DIRS[*]}; service-only builds can otherwise use stale shared artifacts." >&2

    local shared_status
    if shared_status=$(git status --porcelain -- "${SHARED_MODULE_DIRS[@]}" 2>/dev/null) && [[ -n "${shared_status}" ]]; then
      echo ">>> WARNING: Uncommitted shared-module changes detected; rebuild with --build-base for a fresh service image." >&2
      echo "${shared_status}" | sed 's/^/>>>   /' >&2
    fi
  fi
}

print_build_context

# --- Function to build the base image ---
build_base() {
  echo ">>> Building base image ${BASE_IMAGE}"

  # The Dockerfile carries a default fallback URL; a value from the environment (CI sets one) wins.
  "${BUILDX_CMD[@]}" build ${CACHE_ARGS[@]+"${CACHE_ARGS[@]}"} ${PROGRESS_ARGS[@]+"${PROGRESS_ARGS[@]}"} \
    ${PULL_ARGS[@]+"${PULL_ARGS[@]}"} \
    ${MAVEN_CENTRAL_FALLBACK_URL:+--build-arg "MAVEN_CENTRAL_FALLBACK_URL=${MAVEN_CENTRAL_FALLBACK_URL}"} \
    -f Dockerfile.opencop-base \
    -t "${BASE_IMAGE}" \
    --load \
    .
}

# --- Function to build a single service image ---
build_service() {
  local module_dir="$1"   # e.g. websocket
  local image_name="$2"   # e.g. opencop-websocket

  echo ">>> Building service '${image_name}' from module '${module_dir}'"

  local git_sha
  git_sha=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)

  echo ">>>   Image tag   : ${OPENCOP_IMAGE_TAG}"
  echo ">>>   Git SHA     : ${git_sha}"

  local branch
  branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "")
  if [[ "${branch}" == "HEAD" || -z "${branch}" ]]; then
    branch="${CI_COMMIT_BRANCH:-}"
    [[ -n "${branch}" ]] && echo ">>>   Branch      : ${branch} (from CI_COMMIT_BRANCH)"
  fi
  local app_version
  app_version=$(APP_VERSION="${APP_VERSION:-}" scripts/derive-app-version.sh "${branch}")
  local revision build_date
  revision=$(git rev-parse HEAD 2>/dev/null || echo "")
  build_date=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  if [[ -z "${app_version}" ]]; then
    echo ">>> WARNING: appVersion is UNSET (branch='${branch:-none}'). Set APP_VERSION=X.Y.Z to stamp a version." >&2
  fi

  echo ">>>   App Version : ${app_version:-<unset>}"
  echo ">>>   Revision    : ${revision:-<unset>}"
  echo ">>>   Build Date  : ${build_date}"

  local module_build_args=()
  if [[ "${module_dir}" == "connect" ]]; then
    module_build_args+=(
      --build-arg "RUNTIME_EXTRA_PACKAGES=libdrm2 libva2 libva-drm2"
      --build-arg JAVA_NATIVE_ACCESS_OPTIONS=--enable-native-access=ALL-UNNAMED
    )
    # Let Maven resolve the Bytedeco classifier inside the Docker target
    # platform. Override explicitly only for one-off diagnostics; future image
    # publishing should produce proper multi-arch images for cloud and Mac devs.
    if [[ -n "${BYTEDECO_CLASSIFIER:-}" ]]; then
      module_build_args+=(--build-arg "BYTEDECO_CLASSIFIER=${BYTEDECO_CLASSIFIER}")
    fi
  fi

  local build_args=()
  build_args=(
    --build-arg OPENCOP_BASE_IMAGE="${BASE_IMAGE}"
    --build-arg MODULE_DIR="${module_dir}"
    --build-arg BUILD_GIT_SHA="${git_sha}"
    --build-arg BUILD_REVISION="${revision}"
    --build-arg BUILD_BRANCH="${branch}"
    --build-arg BUILD_DATE="${build_date}"
    --build-arg APP_VERSION="${app_version}"
    ${module_build_args[@]+"${module_build_args[@]}"}
  )
  local output_image="$image_name:$OPENCOP_IMAGE_TAG"
  if [[ "$module_dir" = core ]]; then
    build_args+=(--build-arg "SYSTEM_LICENSE_EDITION=$CORE_EDITION")
    if [[ "$CORE_EDITION" = restricted ]]; then
      build_args+=(--build-arg "SYSTEM_LICENSE_ID=$LICENSE_ID"
                   --build-arg "SYSTEM_LICENSE_PUBLIC_KEY=$LICENSE_PUBLIC_KEY")
      output_image="$CORE_STAGING_REF"
    fi
  fi

  # Label strategy: image TAGS are the primary identity surface; these labels are
  # supplementary, retag-proof provenance, stamped here because CI and on-host
  # builds both route through this script. Docker cannot remove labels inherited
  # from a base image (only override them key-by-key), and the ecosystem norm is
  # to tolerate them, so `docker inspect` may also show base-image labels. Known,
  # accepted limitation:
  # an OpenCOP-stamped key always overrides the inherited value, and OpenCOP
  # emits version/branch labels only when the value exists (never empty strings).
  if [[ -n "${app_version}" ]]; then
    build_args+=(--label "org.opencontainers.image.version=${app_version}")
  fi
  if [[ -n "${branch}" ]]; then
    build_args+=(--label "com.opencop.image.branch=${branch}")
  fi
  # The base check matches the base's recorded bundle to the checkout's configuration.
  # The service check verifies the expected versioned ZIP entry names in its JAR.
  if grep -qxF -- "${module_dir}" <<< "${CONSUMING_SERVICES}" && [[ -n "${IMAGE_PLUGINS}" ]]; then
    build_args+=(--label "com.opencop.image.plugins=${IMAGE_PLUGINS}")
  fi

  # CI passes a compliance toolkit image so the build adds /licenses. Without
  # it the image has none and must not be pushed.
  if [[ -n "${COMPLIANCE_TOOLS_IMAGE:-}" ]]; then
    build_args+=(
      --build-arg "COMPLIANCE_TOOLS_IMAGE=${COMPLIANCE_TOOLS_IMAGE}"
      --build-arg FINAL_STAGE=service-licensed
      --build-arg "IMAGE_NAME=${image_name}"
    )
    if [[ "${SKIP_AUDIT_NOTICES:-}" != true ]]; then
      build_args+=(--build-context "third-party-notices=${THIRD_PARTY_NOTICES_DIR}")
    fi
  fi

  "${BUILDX_CMD[@]}" build ${CACHE_ARGS[@]+"${CACHE_ARGS[@]}"} ${PROGRESS_ARGS[@]+"${PROGRESS_ARGS[@]}"} \
    -f Dockerfile \
    "${build_args[@]}" \
    -t "$output_image" \
    --load \
    .
}

prune_old_logs() {
  local root="build-logs"
  mkdir -p "$root"

  # Get directories sorted newest -> oldest
  dirs=()
  while IFS= read -r entry; do
    dirs+=("$entry")
  done < <(ls -1 "$root" | sort -r)

  # If <= 5, nothing to delete
  if (( ${#dirs[@]} <= 5 )); then return; fi

  # Safety: root must not be empty or '/'
  if [[ -z "${root:-}" || "$root" == "/" ]]; then
    echo "ERROR: Log root directory invalid: '$root'"
    exit 1
  fi

  # Remove everything after the first 5
  for ((i=5; i<${#dirs[@]}; i++)); do
    dir_to_delete="${root}/${dirs[$i]}"

    # Ensure deletion target is inside root
    case "$dir_to_delete" in
      "$root"/*) ;;  # OK
      *)
        echo "ERROR: refusing to delete unexpected path: '$dir_to_delete'"
        exit 1
        ;;
    esac

    rm -rf -- "${dir_to_delete:?}"
  done
}

# --- Third-party notices for the compliance build ---
# A licensed image carries the license audit's notices unless SKIP_AUDIT_NOTICES
# says otherwise; refuse to start the builds without them rather than fail
# inside each one.
case "${SKIP_AUDIT_NOTICES:-}" in
  "" | true | false) ;;
  *) echo "ERROR: SKIP_AUDIT_NOTICES must be true, false or empty; got '${SKIP_AUDIT_NOTICES}'" >&2; exit 1 ;;
esac
if [[ -n "${COMPLIANCE_TOOLS_IMAGE:-}" && "${SKIP_AUDIT_NOTICES:-}" != true ]]; then
  THIRD_PARTY_NOTICES_DIR=${THIRD_PARTY_NOTICES_DIR:-}
  if [[ -z "${THIRD_PARTY_NOTICES_DIR}" || ! -s "${THIRD_PARTY_NOTICES_DIR}/third-party-notices.txt" ]]; then
    echo "ERROR: COMPLIANCE_TOOLS_IMAGE needs THIRD_PARTY_NOTICES_DIR, a folder holding the license audit's third-party-notices.txt" >&2
    exit 1
  fi
fi

# --- Maven repository cache (opt-in) ---
# The Dockerfiles resolve dependencies into the BuildKit cache mount opencop-maven-repository. A RUN
# step can see that mount but the host cannot, and the mount is lost with the Docker daemon, so the
# host folder is copied into it before the builds and back out when this script exits. Neither copy
# changes the exit status: a cache problem only means the next build runs cold.
# A trailing slash would put the staging folders below inside the cache folder.
MAVEN_REPO_CACHE_DIR=${MAVEN_REPO_CACHE_DIR:-}
MAVEN_REPO_CACHE_DIR=${MAVEN_REPO_CACHE_DIR%/}
MAVEN_REPO_CACHE_IMAGE=alpine:3.24
MAVEN_REPO_CACHE_MOUNT=type=cache,id=opencop-maven-repository,target=/cache,sharing=locked
# A value unique to this run makes the copy steps miss the layer cache, so they always run. Not
# --no-cache: BuildKit gives a --no-cache build an empty cache mount and discards the old one.
MAVEN_REPO_CACHE_RUN="$(date +%s)-$$"

seed_maven_repo_cache() {
  if [[ ! -d "${MAVEN_REPO_CACHE_DIR}" || -z "$(ls -A "${MAVEN_REPO_CACHE_DIR}")" ]]; then
    echo ">>> Maven repository cache: ${MAVEN_REPO_CACHE_DIR} is empty; Maven downloads every dependency."
    return
  fi

  echo ">>> Maven repository cache: seeding from ${MAVEN_REPO_CACHE_DIR}"
  if ! "${BUILDX_CMD[@]}" build ${PROGRESS_ARGS[@]+"${PROGRESS_ARGS[@]}"} \
      --build-arg "MAVEN_REPO_CACHE_RUN=${MAVEN_REPO_CACHE_RUN}" \
      --output type=cacheonly \
      -f - \
      "${MAVEN_REPO_CACHE_DIR}" <<EOF
FROM ${MAVEN_REPO_CACHE_IMAGE}
ARG MAVEN_REPO_CACHE_RUN
RUN --mount=${MAVEN_REPO_CACHE_MOUNT} --mount=type=bind,target=/seed \
    cp -a /seed/. /cache/
EOF
  then
    echo ">>> WARNING: could not seed the Maven repository cache; Maven downloads every dependency." >&2
  fi
}

export_maven_repo_cache() {
  local staging previous
  # A staging folder of its own per run, so concurrent runs on one cache folder cannot clear each
  # other's export.
  staging="$(mktemp -d "${MAVEN_REPO_CACHE_DIR}.export.XXXXXX")" || return 1

  echo ">>> Maven repository cache: exporting to ${MAVEN_REPO_CACHE_DIR}"
  # com/opencop is rebuilt from source in every Maven step, so it is never worth keeping.
  if ! "${BUILDX_CMD[@]}" build ${PROGRESS_ARGS[@]+"${PROGRESS_ARGS[@]}"} \
      --build-arg "MAVEN_REPO_CACHE_RUN=${MAVEN_REPO_CACHE_RUN}" \
      --output "type=local,dest=${staging}" \
      - <<EOF
FROM ${MAVEN_REPO_CACHE_IMAGE} AS export
ARG MAVEN_REPO_CACHE_RUN
RUN --mount=${MAVEN_REPO_CACHE_MOUNT} \
    mkdir /export && cp -a /cache/. /export/ && rm -rf /export/com/opencop
FROM scratch
COPY --from=export /export /
EOF
  then
    echo ">>> WARNING: could not export the Maven repository cache; kept the previous copy." >&2
    rm -rf -- "${staging}"
    return
  fi

  # An empty export means no Maven step ran; keep the previous copy rather than erase it.
  if [[ -z "$(ls -A "${staging}")" ]]; then
    echo ">>> Maven repository cache: nothing to export; kept the previous copy."
    rm -rf -- "${staging}"
    return
  fi

  # Swap through a side folder so a failure leaves the previous copy in place. The checks are
  # explicit because this runs with errexit off (see the EXIT handler below).
  previous="${MAVEN_REPO_CACHE_DIR}.previous"
  rm -rf -- "${previous}"
  if [[ -e "${MAVEN_REPO_CACHE_DIR}" ]] && ! mv -- "${MAVEN_REPO_CACHE_DIR}" "${previous}"; then
    rm -rf -- "${staging}"
    return 1
  fi
  if ! mv -- "${staging}" "${MAVEN_REPO_CACHE_DIR}"; then
    [[ ! -e "${previous}" ]] || mv -- "${previous}" "${MAVEN_REPO_CACHE_DIR}"
    rm -rf -- "${staging}"
    return 1
  fi
  rm -rf -- "${previous}"
}

# Keep the original status and remove only this invocation's temporary image reference.
finish_build() {
  local status=$?
  if [[ -n "$CORE_STAGING_REF" ]]; then
    docker image rm "$CORE_STAGING_REF" >/dev/null 2>&1 || true
    rmdir "$CORE_STAGING_DIR" || true
  fi
  if [[ -n "$MAVEN_REPO_CACHE_DIR" ]]; then
    export_maven_repo_cache \
      || echo ">>> WARNING: could not export the Maven repository cache; it may be incomplete." >&2
  fi
  exit "${status}"
}

if [[ -n "$LICENSE_PUBLIC_KEY" ]]; then
  CORE_STAGING_DIR=$(mktemp -d)
  CORE_STAGING_REF="${CORE_OUTPUT%:*}:nts-build-${CORE_STAGING_DIR##*/}"
fi
trap finish_build EXIT

if [[ -n "${MAVEN_REPO_CACHE_DIR}" ]]; then
  if [[ ${#CACHE_ARGS[@]} -gt 0 ]]; then
    # --no-cache builds start from an empty Maven cache mount, so seeding it would be wasted.
    echo ">>> Maven repository cache: not seeding, because --clean empties the Maven cache."
  else
    seed_maven_repo_cache
  fi
fi

# --- Build base image if requested ---
if [[ "${BUILD_BASE}" -eq 1 ]]; then
  build_base
fi

# If no modules specified and only --build-base was used, we're done
if [[ ${#MODULE_SPECS[@]} -eq 0 ]]; then
  exit 0
fi

# --- Refresh the service Dockerfile's registry base images ---
# Service builds cannot pass --pull: the builder stage starts FROM the local
# opencop-base image, which no registry holds. Pull the other bases instead.
pull_service_base_images() {
  local images image
  # Assigned on its own line so that, under set -e, an unreadable Dockerfile
  # stops the build; a failure inside a for loop's word list would not.
  # Skips build-arg bases, earlier stage names and scratch, which no registry serves.
  images=$(awk 'toupper($1) == "FROM" {
    if ($2 !~ /\$/ && !stages[tolower($2)] && tolower($2) != "scratch") print $2
    if (toupper($3) == "AS") stages[tolower($4)] = 1
  }' Dockerfile | sort -u)
  if [[ -z "${images}" ]]; then
    echo "ERROR: found no registry base images to pull in Dockerfile." >&2
    exit 1
  fi
  for image in ${images}; do
    echo ">>> Pulling base image ${image}"
    docker pull --quiet "${image}"
  done
}

if [[ ${#PULL_ARGS[@]} -gt 0 ]]; then
  pull_service_base_images
fi

# --- Build services ---
if [[ "${SEQUENTIAL}" -eq 0 && ${#MODULE_SPECS[@]} -gt 1 ]]; then
  prune_old_logs

  LOG_ROOT="./build-logs"
  DATE_TAG=$(date +"%Y%m%d-%H%M%S")
  LOG_DIR="${LOG_ROOT}/${DATE_TAG}"
  mkdir -p "${LOG_DIR}"

  echo ">>> Building services in parallel (MAX_JOBS=${MAX_JOBS})"
  echo ">>> Logs will be stored in ${LOG_DIR}"
  pids=()
  failed=0
  job_count=0

  for spec in "${MODULE_SPECS[@]}"; do
    module_dir="${spec%%:*}"
    image_name="${spec##*:}"
    log_file="${LOG_DIR}/${image_name}.log"

    echo "[Started] ${image_name}"
    (
      if build_service "${module_dir}" "${image_name}" >"${log_file}" 2>&1; then
        echo "[OK] ${image_name}"
      else
        echo "[FAIL] ${image_name} (see ${log_file})"
        : > "${log_file}.failed"
        exit 1
      fi
    ) &
    pids+=($!)

    ((++job_count))

    # Simple batch limiter: wait every MAX_JOBS jobs
    if (( job_count % MAX_JOBS == 0 )); then
      for pid in "${pids[@]}"; do
        wait "$pid" || failed=1
      done
      pids=()
    fi
  done

  # Wait for any remaining jobs
  for pid in "${pids[@]}"; do
    wait "$pid" || failed=1
  done

  if [[ "$failed" -eq 1 ]]; then
    # CI keeps only this job's output, so show each failure's reason here, one log at a time.
    for failed_marker in "${LOG_DIR}"/*.failed; do
      # A build killed before writing its marker leaves the glob unmatched.
      [[ -e "${failed_marker}" ]] || continue
      log_file="${failed_marker%.failed}"
      image_name="$(basename "${log_file}" .log)"
      echo ">>> ${image_name}: the last ${FAILED_LOG_LINES} lines of ${log_file}"
      tail -n "${FAILED_LOG_LINES}" "${log_file}" | awk -v prefix="  ${image_name} | " '{ print prefix $0 }'
    done
    echo ">>> Some builds FAILED. Check logs in ${LOG_DIR}"
    exit 1
  fi
else
  echo ">>> Building services sequentially"
  for spec in "${MODULE_SPECS[@]}"; do
    module_dir="${spec%%:*}"
    image_name="${spec##*:}"
    echo "[Started] ${image_name}"
    if build_service "${module_dir}" "${image_name}"; then
      echo "[OK] ${image_name}"
    else
      echo "[FAIL] ${image_name}"
      exit 1
    fi
  done
fi

if [[ -n "$CORE_STAGING_REF" ]]; then
  core_id=$(docker image inspect --format '{{.Id}}' "$CORE_STAGING_REF")
  python3 "$private_tools/verify-image.py" "$core_id" "$LICENSE_ID" "$LICENSE_ISSUER_FINGERPRINT"
  docker image tag "$core_id" "$CORE_OUTPUT"
  printf '>>> Verified Core image %s (%s)\n' "$CORE_OUTPUT" "$core_id"
fi

report_build_success() {
  local elapsed=$(( SECONDS - START_TIME ))
  printf '>>> All builds completed successfully in %dm %ds.\n' "$(( elapsed / 60 ))" "$(( elapsed % 60 ))"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  report_build_success
fi
