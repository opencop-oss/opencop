#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail
export LC_ALL=C

# service-entrypoint-test.sh
# Fixture tests for service-entrypoint.sh. Each case runs a copy of the entrypoint whose fixed
# /app paths point into a scratch directory, with a stand-in `java` that records its arguments,
# its process ID and the environment it received. Every case runs under each of these shells
# found here: Bash -p, which the image runs the entrypoint with, and BusyBox ash, kept as a
# portability check; --require-image-shells (CI) requires both. dash is not one: it drops
# environment variables whose names are not shell identifiers, such as opencop.db.url.
#
# These tests check the launch decision and the Java command line. ServiceEntrypointIT
# checks class-path precedence against a packaged Boot jar. Use an image run for container
# signals and the process user's access through a mount.
# These fixtures require GNU coreutils timeout. Image-shell verification uses the image path.

require_image_shells=false
if [[ "${1:-}" == --require-image-shells && $# -eq 1 ]]; then
  require_image_shells=true
elif [[ $# -ne 0 ]]; then
  echo "Usage: $0 [--require-image-shells]" >&2
  exit 1
fi

failed=0
total=0
skipped=0
case_number=0
scan_start='opencop-entrypoint: checking external plugin directory permissions'

shells=()
command -v bash > /dev/null 2>&1 && shells+=("bash -p")
command -v busybox > /dev/null 2>&1 && busybox sh -c 'exit 0' 2> /dev/null && shells+=("busybox sh")
[[ ${#shells[@]} -gt 0 ]] || { echo "FAIL: neither bash nor busybox is available" >&2; exit 1; }

if "${require_image_shells}" && [[ ${#shells[@]} -ne 2 ]]; then
  echo "FAIL: image-shell verification requires both Bash and BusyBox ash" >&2
  exit 1
fi

# Permission failures are invisible to root. Run those cases as an unprivileged user when the
# tests run as root, as CI does. Without that user, strict mode fails and local mode skips those cases.
# Keep this assignment on one line so prerequisite tests can replace the identity search path.
system_path=/usr/bin:/bin:/usr/sbin:/sbin
system_id=$(env -i PATH="${system_path}" bash -p -c 'type -P id')
fixture_uid=$(env -i PATH="${system_path}" "${system_id}" -u)
unprivileged=()
if [[ "${fixture_uid}" -eq 0 ]] &&
  env -i PATH="${system_path}" "${system_id}" nobody > /dev/null 2>&1 &&
  env -i PATH="${system_path}" su -s /bin/sh nobody -c 'exit 0' > /dev/null 2>&1; then
  unprivileged=(env -i PATH="${system_path}" su -s /bin/sh nobody -c)
fi

if "${require_image_shells}" && [[ "${fixture_uid}" -eq 0 && ${#unprivileged[@]} -eq 0 ]]; then
  echo "FAIL: image-shell verification as root requires the nobody account and the ability to switch to it" >&2
  exit 1
fi

is_gnu_timeout() {
  local version
  [[ "$1" == /* ]] && version="$("$1" --version 2>/dev/null)" &&
    [[ "${version}" == 'timeout (GNU coreutils)'* ]]
}

timeout_path=/usr/bin/timeout
fixture_timeout="${timeout_path}"
if ! is_gnu_timeout "${timeout_path}" && ! "${require_image_shells}"; then
  for timeout_name in gtimeout timeout; do
    timeout_path="$(type -P "${timeout_name}")" || continue
    is_gnu_timeout "${timeout_path}" || continue
    fixture_timeout=timeout
    break
  done
fi
if ! is_gnu_timeout "${timeout_path}"; then
  echo "FAIL: service-entrypoint tests require GNU coreutils timeout (gtimeout on macOS, /usr/bin/timeout for image-shell verification)" >&2
  exit 1
fi

# Require explicit modes for fixture paths that the unprivileged test user must access.
umask 077

# Root must not open files or execute the relocated launcher through a directory
# entry an unprivileged account can replace. Check the physical chain top-down.
trusted_scratch_parent() {
  local directory="$1" parent metadata owner mode bits
  if [[ "${directory}" != / ]]; then
    parent="${directory%/*}"
    trusted_scratch_parent "${parent:-/}" || return 1
  fi
  # Read type, ownership and mode together without following the final component.
  if metadata="$(stat -c '%u %f' -- "${directory}" 2>/dev/null)"; then
    read -r owner mode <<< "${metadata}"
    [[ "${mode}" =~ ^[[:xdigit:]]+$ ]] || return 1
    bits=$((16#${mode}))
  else
    metadata="$(stat -f '%u %p' "${directory}" 2>/dev/null)" || return 1
    read -r owner mode <<< "${metadata}"
    [[ "${mode}" =~ ^[0-7]+$ ]] || return 1
    bits=$((8#${mode}))
  fi
  [[ "${owner}" == 0 ]] &&
    (( (bits & 0170000) == 0040000 && ((bits & 022) == 0 || (bits & 01000) != 0) ))
}

physical_scratch_parent() {
  local directory="$1" physical
  [[ "${directory}" == /* ]] || directory="./${directory}"
  # The sentinel keeps trailing newlines in the path through command substitution.
  physical="$(CDPATH= cd -P -- "${directory}" >/dev/null 2>&1 && pwd -P 2>/dev/null && printf '.')" || return 1
  [[ "${physical}" == /*$'\n.' ]] || return 1
  printf '%s' "${physical}"
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
scratch_parent="${TMPDIR:-/tmp}"
shim_parent=/tmp
if [[ "${fixture_uid}" -eq 0 ]]; then
  scratch_parent="$(physical_scratch_parent "${scratch_parent}")" ||
    { printf 'FAIL: TMPDIR: cannot resolve directory\n' >&2; exit 1; }
  shim_parent="$(physical_scratch_parent "${shim_parent}")" ||
    { printf 'FAIL: shim parent: cannot resolve directory\n' >&2; exit 1; }
  scratch_parent="${scratch_parent%$'\n.'}"
  shim_parent="${shim_parent%$'\n.'}"
  if ! trusted_scratch_parent "${scratch_parent}"; then
    printf 'FAIL: TMPDIR: directory or ancestor is not trusted\n' >&2
    exit 1
  fi
  if ! trusted_scratch_parent "${shim_parent}"; then
    printf 'FAIL: shim parent: directory or ancestor is not trusted\n' >&2
    exit 1
  fi
  if [[ ${#unprivileged[@]} -gt 0 ]] &&
    ! "${unprivileged[@]}" 'test -x "$1"' -- sh "${scratch_parent}" > /dev/null 2>&1; then
    scratch_parent="${shim_parent}"
  fi
fi
work_dir="$(mktemp -d "${scratch_parent}/service-entrypoint-test.XXXXXX")"
fake_bin=
trap 'chmod -R u+rwx "${work_dir}" 2>/dev/null || true; rm -rf "${work_dir}"; if [[ -n "${fake_bin}" ]]; then rm -rf "${fake_bin}"; fi' EXIT
# Permission cases may run as an unprivileged user, who needs to reach the scratch tree.
chmod 0755 "${work_dir}"


# Keep command shims out of TMPDIR because colons split PATH entries.
fake_bin="$(mktemp -d "${shim_parent}/service-entrypoint-shims.XXXXXX")"
chmod 0755 "${fake_bin}"
fixture_path="${fake_bin}:${system_path}"
nobody_path="${fake_bin}:/usr/bin:/bin"
# bash, because it keeps dotted variable names, so the record shows what the entrypoint passed.
cat > "${fake_bin}/java" <<'JAVA'
#!/bin/bash -p
{
  printf 'pid=%s\n' "$$"
  printf 'JAVA_TOOL_OPTIONS=%s\n' "${JAVA_TOOL_OPTIONS-<unset>}"
  printf 'JDK_JAVA_OPTIONS=%s\n' "${JDK_JAVA_OPTIONS-<unset>}"
  if [[ -n "${UNRELATED_VALUE+x}" ]]; then
    printf 'UNRELATED_VALUE=[%s]\n' "${UNRELATED_VALUE}"
  fi
  env | grep '^opencop\.' | sort | sed 's/^/dotted=/'
  for argument do
    printf 'arg=[%s]\n' "${argument}"
  done
} > "${JAVA_RECORD}"
JAVA
chmod 0755 "${fake_bin}/java"
if [[ "${fixture_timeout}" == timeout ]]; then
  ln -s "${timeout_path}" "${fake_bin}/timeout"
fi


# new_case: a scratch /app with the entrypoint, an application jar and a record location.
new_case() {
  case_number=$((case_number + 1))
  case_dir="${work_dir}/case-${case_number}"
  app_dir="${case_dir}/app with space"
  plugin_dir="${app_dir}/plugins"
  launch_args="arg=[-Dloader.home=/usr/local/lib/opencop-loader]
arg=[-Dloader.path=BOOT-INF/classes,BOOT-INF/lib,${plugin_dir}]
arg=[-cp]
arg=[${app_dir}/app.jar]
arg=[org.springframework.boot.loader.launch.PropertiesLauncher]"
  record="${case_dir}/java.txt"
  stderr_file="${case_dir}/capture/stderr.txt"
  mkdir -p "${app_dir}"
  mkdir -m 0700 "${case_dir}/capture"
  chmod 0755 "${case_dir}" "${app_dir}"
  (umask 077; : > "${record}")
  printf 'jar' > "${app_dir}/app.jar"
  entrypoint="${case_dir}/service-entrypoint.sh"
  sed -e 's|^app_jar=/app/app.jar$|app_jar="${ENTRYPOINT_TEST_APP_JAR}"|' \
    -e 's|^plugin_dir=/app/plugins$|plugin_dir="${ENTRYPOINT_TEST_PLUGIN_DIR}"|' \
    -e "s|^  /usr/bin/timeout |  ${fixture_timeout} |" \
    "${SCRIPT_DIR}/service-entrypoint.sh" > "${entrypoint}"
  chmod 0755 "${entrypoint}"
  grep -qxF 'app_jar="${ENTRYPOINT_TEST_APP_JAR}"' "${entrypoint}" \
    && grep -qxF 'plugin_dir="${ENTRYPOINT_TEST_PLUGIN_DIR}"' "${entrypoint}" \
    || { echo "FAIL: could not relocate the entrypoint fixture paths" >&2; exit 1; }
}

# run_entrypoint <shell> <env assignments...> -- <arguments...>
# Runs in a clean environment so the developer's own JVM option variables cannot leak in.
# Sets: status, stderr_text, and record_text (empty when java never started).
run_entrypoint() {
  local shell="$1"
  shift
  local assignments=()
  while [[ $# -gt 0 && "$1" != -- ]]; do
    assignments+=("$1")
    shift
  done
  [[ $# -gt 0 ]] && shift
  local pid_file="${case_dir}/capture/pid.txt"
  : > "${record}"
  status=0
  # The outer bash writes its PID and execs the entrypoint, so a java that the entrypoint exec'd
  # has the same PID. bash rather than sh: dash, the sh of some systems, would drop dotted names.
  env -i PATH="${fixture_path}" JAVA_RECORD="${record}" \
    ENTRYPOINT_TEST_APP_JAR="${app_dir}/app.jar" ENTRYPOINT_TEST_PLUGIN_DIR="${plugin_dir}" \
    ${assignments[@]+"${assignments[@]}"} \
    bash -p -c 'printf "%s" "$$" > "$1"; shift; exec "$@"' bash "${pid_file}" \
    ${shell} "${entrypoint}" "$@" 2> "${stderr_file}" || status=$?
  stderr_text="$(printable_capture < "${stderr_file}")"
  record_text=""
  if [[ -f "${record}" ]]; then
    record_text="$(cat "${record}")"
  fi
  launcher_pid="$(cat "${pid_file}" 2> /dev/null || true)"
}

# run_unprivileged <shell> <env assignments...>: one plugin-mode run as the unprivileged user.
run_unprivileged() {
  local shell="$1"
  shift
  : > "${record}"
  chown nobody "${record}"
  status=0
  local shell_words
  read -r -a shell_words <<< "${shell}"
  "${unprivileged[@]}" 'exec "$@"' -- sh env -i \
    PATH="${nobody_path}" JAVA_RECORD="${record}" \
    ENTRYPOINT_TEST_APP_JAR="${app_dir}/app.jar" ENTRYPOINT_TEST_PLUGIN_DIR="${plugin_dir}" \
    "$@" "${shell_words[@]}" "${entrypoint}" 2> "${stderr_file}" || status=$?
  stderr_text="$(printable_capture < "${stderr_file}")"
  record_text=""
  if [[ -f "${record}" ]]; then
    record_text="$(cat "${record}")"
  fi
}

print_label() {
  printf '%s: ' "$1"
  printf '%s' "$2" | tr -c ' -~' '?'
  printf '\n'
}

pass() {
  total=$((total + 1))
  print_label PASS "$1"
}

printable_capture() {
  tr -c ' -~\n' '?'
}

fail() {
  total=$((total + 1))
  failed=1
  print_label FAIL "$1" >&2
  [[ -n "${2:-}" ]] && printf '%s\n' "$2" | printable_capture | sed 's/^/  /' >&2
  return 0
}

skip() {
  skipped=$((skipped + 1))
  print_label SKIP "$1"
}

# expect_java <name> <expected record lines, without pid>
expect_java() {
  local name="$1" expected="$2"
  local actual
  actual="$(printf '%s\n' "${record_text}" | grep -v '^pid=' || true)"
  if [[ "${status}" -ne 0 ]]; then
    fail "${name}: exited ${status}" "${stderr_text}"
  elif [[ "${actual}" != "${expected}" ]]; then
    fail "${name}: unexpected java invocation" "expected:
${expected}
actual:
${actual}"
  elif [[ "${record_text}" != *"pid=${launcher_pid}"* ]]; then
    fail "${name}: java did not replace the entrypoint process (exec)" "${record_text}"
  else
    pass "${name}"
  fi
}

# Escape the printable fixture paths as they appear inside a quoted detail.
quote_detail() {
  local detail
  detail="$(printf '%s' "$1" | tr -c ' -~' '?')"
  detail=${detail//\\/\\\\}
  printf '%s' "${detail//\"/\\\"}"
}

# An exact expectation is compared with the full capture, including any expected scan
# marker. Otherwise require a printable refusal line with an optional leading marker.
valid_refusal() {
  if [[ -n "$1" ]]; then
    printf '%s\n' "$1" | cmp -s - "${stderr_file}"
    return
  fi
  local refusal_file="${stderr_file}"
  if head -n 1 "${stderr_file}" | cmp -s - <(printf '%s\n' "${scan_start}"); then
    refusal_file="${case_dir}/capture/refusal.txt"
    tail -n +2 "${stderr_file}" > "${refusal_file}"
  fi
  if printf '%s\n' "${scan_start}" | cmp -s - "${refusal_file}"; then
    return 1
  fi
  grep -q '^opencop-entrypoint: ' "${refusal_file}" &&
  [[ "$(wc -l < "${refusal_file}")" -eq 1 &&
     "$(tail -c 1 "${refusal_file}" | od -An -tu1)" -eq 10 &&
     "$(tr -d ' -~\n' < "${refusal_file}" | wc -c)" -eq 0 ]]
}

# expect_refused <name> <stderr fragment> [forbidden text] [exact stderr without its final newline]
expect_refused() {
  local name="$1" fragment="$2" forbidden="${3:-}" exact_stderr="${4:-}"
  if [[ "${status}" -ne 78 ]]; then
    fail "${name}: expected exit 78, got ${status}" "${stderr_text}${record_text:+
java ran:
${record_text}}"
  elif [[ -n "${record_text}" ]]; then
    fail "${name}: java started despite the refusal" "${record_text}"
  elif ! valid_refusal "${exact_stderr}"; then
    if [[ -n "${exact_stderr}" ]]; then
      local actual_bytes
      read -r actual_bytes < <(wc -c < "${stderr_file}")
      fail "${name}: stderr differs from the expected records" "expected stderr ($(( ${#exact_stderr} + 1 )) bytes):
${exact_stderr}
actual stderr (${actual_bytes} bytes):
${stderr_text}"
    else
      fail "${name}: diagnostic is not a single valid refusal line" "${stderr_text}"
    fi
  elif [[ -z "${exact_stderr}" && "${stderr_text}" != *"${fragment}"* ]]; then
    fail "${name}: diagnostic lacks '${fragment}'" "${stderr_text}"
  elif [[ -n "${forbidden}" && "${stderr_text}" == *"${forbidden}"* ]]; then
    fail "${name}: diagnostic exposes '${forbidden}'" "${stderr_text}"
  else
    pass "${name}"
  fi
}

# Drive the actual refusal assertion with malformed raw files whose readable
# diagnostic would otherwise survive the display normalization or shell capture.
new_case
for malformed_capture in missing-newline extra-record unterminated-extra-record nul bel scan-start-only \
  two-markers-no-refusal two-markers-then-refusal; do
  case "${malformed_capture}" in
    missing-newline) printf 'opencop-entrypoint: fixture?' ;;
    extra-record) printf 'opencop-entrypoint: fixture?\nextra record\n' ;;
    unterminated-extra-record) printf 'opencop-entrypoint: fixture?\nextra record' ;;
    nul) printf 'opencop-entrypoint: fixture\000\n' ;;
    bel) printf 'opencop-entrypoint: fixture\007\n' ;;
    scan-start-only) printf '%s\n' "${scan_start}" ;;
    two-markers-no-refusal) printf '%s\n' "${scan_start}" "${scan_start}" ;;
    two-markers-then-refusal) printf '%s\n' "${scan_start}" "${scan_start}" 'opencop-entrypoint: fixture' ;;
  esac > "${stderr_file}"
  capture_result="${case_dir}/capture/assertion.txt"
  if (
    failed=0 status=78 record_text=
    stderr_text="$(printable_capture < "${stderr_file}")"
    expect_refused "malformed fixture" fixture
    [[ "${failed}" -eq 1 ]]
  ) > "${capture_result}" 2>&1 &&
    grep -qF 'diagnostic is not a single valid refusal line' "${capture_result}" &&
    [[ "$(tr -d ' -~\n' < "${capture_result}" | wc -c)" -eq 0 ]]; then
    pass "refusal assertion safely rejects ${malformed_capture}"
  else
    fail "refusal assertion safely rejects ${malformed_capture}"
  fi
done

options_unset=$'JAVA_TOOL_OPTIONS=<unset>\nJDK_JAVA_OPTIONS=<unset>'

for shell in "${shells[@]}"; do
  label="[${shell}]"

  # --- Ordinary launch -------------------------------------------------------------------------
  new_case
  run_entrypoint "${shell}" -- --server.port=9 "two words" "" '*'
  expect_java "${label} unset keeps java -jar and every argument" "${options_unset}
arg=[-jar]
arg=[${app_dir}/app.jar]
arg=[--server.port=9]
arg=[two words]
arg=[]
arg=[*]"

  new_case
  run_entrypoint "${shell}" OPENCOP_PLUGIN_DIR= -- run
  expect_java "${label} empty keeps java -jar" "${options_unset}
arg=[-jar]
arg=[${app_dir}/app.jar]
arg=[run]"

  # The ordinary launch never consults loader settings, so inherited ones change nothing there.
  new_case
  run_entrypoint "${shell}" LOADER_PATH=/elsewhere \
    "JAVA_TOOL_OPTIONS=-javaagent:/app/agent.jar -Dloader.path=/elsewhere" \
    "JDK_JAVA_OPTIONS=--enable-native-access=ALL-UNNAMED" --
  expect_java "${label} unset ignores loader settings and passes JVM options through" \
    "JAVA_TOOL_OPTIONS=-javaagent:/app/agent.jar -Dloader.path=/elsewhere
JDK_JAVA_OPTIONS=--enable-native-access=ALL-UNNAMED
arg=[-jar]
arg=[${app_dir}/app.jar]"

  # Services read settings from variables such as opencop.db.url, which are not shell identifiers.
  new_case
  mkdir -p "${plugin_dir}"
  for mode in "" "${plugin_dir}"; do
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${mode}" "opencop.db.url=jdbc:postgresql://db/x" \
      "opencop.blob.mode=a b" --
    if [[ "${status}" -eq 0 && "${record_text}" == *"dotted=opencop.blob.mode=a b"* \
      && "${record_text}" == *"dotted=opencop.db.url=jdbc:postgresql://db/x"* ]]; then
      pass "${label} passes dotted environment names to java (plugin dir '${mode}')"
    else
      fail "${label} passes dotted environment names to java (plugin dir '${mode}')" \
        "${stderr_text}
${record_text}"
    fi
  done

  if [[ "${shell}" == "bash -p" ]]; then
    new_case
    mkdir "${plugin_dir}"
    startup_env="${case_dir}/startup-env.sh"
    startup_marker="${case_dir}/startup-marker"
    printf ': > %q\n' "${startup_marker}" > "${startup_env}"
    value_sentinel='fixture-value-for-trace-check'
    for mode in "" "${plugin_dir}"; do
      run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${mode}" "BASH_ENV=${startup_env}" \
        SHELLOPTS=xtrace "JAVA_TOOL_OPTIONS=-Dtrace.fixture=${value_sentinel}" --
      if [[ "${status}" -eq 0 && ! -e "${startup_marker}" \
        && "${record_text}" == *"JAVA_TOOL_OPTIONS=-Dtrace.fixture=${value_sentinel}"* \
        && "${stderr_text}" != *"${value_sentinel}"* && "${stderr_text}" != *"+ "* ]]; then
        pass "${label} ignores inherited Bash startup settings (plugin dir '${mode}')"
      else
        fail "${label} ignores inherited Bash startup settings (plugin dir '${mode}')" "${stderr_text}"
      fi
    done
  fi

  # --- Plugin launch ---------------------------------------------------------------------------
  new_case
  mkdir -p "${plugin_dir}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" -- "two words" ""
  expect_java "${label} empty plugin directory uses the host-first PropertiesLauncher" "${options_unset}
${launch_args}
arg=[two words]
arg=[]"
  if {
    printf '%s\n' "${scan_start}"
    printf 'opencop-entrypoint: selected external plugin directory %s; see application logs for contribution observations\n' \
      "${plugin_dir}"
  } | cmp -s - "${stderr_file}"; then
    pass "${label} plugin launch logs scan start before identifying the selected directory"
  else
    fail "${label} plugin launch logs scan start before identifying the selected directory" "${stderr_text}"
  fi

  new_case
  mkdir -p "${plugin_dir}/nested"
  printf 'jar' > "${plugin_dir}/typeahead.jar"
  printf 'zip' > "${plugin_dir}/nested/extra.zip"
  printf 'text' > "${plugin_dir}/README.txt"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
    "JAVA_TOOL_OPTIONS=-javaagent:/app/agent.jar -Dotel.instrumentation.micrometer.enabled=true" \
    "JDK_JAVA_OPTIONS=--enable-native-access=ALL-UNNAMED" --
  expect_java "${label} plugin launch preserves the JVM option variables" \
    "JAVA_TOOL_OPTIONS=-javaagent:/app/agent.jar -Dotel.instrumentation.micrometer.enabled=true
JDK_JAVA_OPTIONS=--enable-native-access=ALL-UNNAMED
${launch_args}"
  # --- Unsupported selections ------------------------------------------------------------------
  for selection in /opt/plugins trailing-slash " " relative/plugins; do
    new_case
    mkdir -p "${plugin_dir}"
    value="${selection}"
    if [[ "${selection}" == trailing-slash ]]; then
      value="${plugin_dir}/"
    fi
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${value}" --
    expect_refused "${label} refuses OPENCOP_PLUGIN_DIR='${value}'" "" "" \
      "opencop-entrypoint: OPENCOP_PLUGIN_DIR must be empty or ${plugin_dir}; mount the plugin directory there instead of setting another path."
  done

  new_case
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} reports only the direct refusal for a missing plugin directory" "" "" \
    "opencop-entrypoint: ${plugin_dir} does not exist; mount the configured plugin directory there."
  if [[ ! -e "${plugin_dir}" ]]; then
    pass "${label} a missing plugin directory is not created"
  else
    fail "${label} a missing plugin directory is not created"
  fi

  new_case
  printf 'file' > "${plugin_dir}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} refuses a regular file" "" "" \
    "opencop-entrypoint: ${plugin_dir} is not a directory; mount a directory of plugin jars there."

  new_case
  mkdir -p "${plugin_dir}"
  ln -s "${case_dir}/absent.jar" "${plugin_dir}/dangling.jar"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} refuses a dangling symlink" "dangling.jar"

  new_case
  mkdir -p "${case_dir}/real plugins"
  printf 'jar' > "${case_dir}/real plugins/typeahead.jar"
  ln -s "${case_dir}/real plugins" "${plugin_dir}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  if [[ "${status}" -eq 0 && "${record_text}" == *"PropertiesLauncher"* ]]; then
    pass "${label} accepts a symlinked plugin directory whose target exists"
  else
    fail "${label} accepts a symlinked plugin directory whose target exists" "${stderr_text}"
  fi

  # --- Inherited loader settings -----------------------------------------------------------------
  for assignment in LOADER_PATH=/elsewhere LOADER_MAIN=com.example.Main loader_path=/elsewhere loader.path=/elsewhere \
    LOADER_CONFIG_LOCATION=/tmp/loader.properties; do
    new_case
    mkdir -p "${plugin_dir}"
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${assignment}" --
    expect_refused "${label} refuses inherited ${assignment%%=*}" "remove ${assignment%%=*}" \
      "${assignment#*=}"
  done

  for variable in JAVA_TOOL_OPTIONS JDK_JAVA_OPTIONS _JAVA_OPTIONS; do
    new_case
    mkdir -p "${plugin_dir}"
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
      "${variable}=-Xmx1g -Dloader.path=/secret-elsewhere" --
    expect_refused "${label} refuses -Dloader.* in ${variable}" "${variable}(-Dloader.*)" \
      "/secret-elsewhere"
  done

  new_case
  mkdir -p "${plugin_dir}"
  multiline=$'ordinary\nLOADER_PATH=continuation-private\nloader_value=other-private'
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "UNRELATED_VALUE=${multiline}" --
  expect_java "${label} preserves multiline unrelated environment values" "${options_unset}
UNRELATED_VALUE=[${multiline}]
${launch_args}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "UNRELATED_VALUE=${multiline}" \
    LOADER_MAIN=actual-private --
  expect_refused "${label} refuses only a genuine loader setting alongside a multiline value" \
    "remove LOADER_MAIN." "continuation-private"

  bidi_override=$'\342\200\256'
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
    "LOADER_${bidi_override}NAME=private-value" --
  expect_refused "${label} renders loader names without Unicode direction controls" \
    "remove LOADER_???NAME." "${bidi_override}"

  for variable in JAVA_TOOL_OPTIONS JDK_JAVA_OPTIONS _JAVA_OPTIONS; do
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
      "${variable}=-D'loa'd\"er.\"main=private-main" --
    expect_refused "${label} refuses partially quoted loader properties in ${variable}" \
      "${variable}(-Dloader.*)" "private-main"
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
      "${variable}=-XX:\"VMOptions\"File=/private-file" --
    expect_refused "${label} refuses a quoted VM options file in ${variable}" \
      "${variable}(-XX:VMOptionsFile)" "/private-file"
  done

  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" \
    'JDK_JAVA_OPTIONS="@/private-args" --disable-@files' --
  expect_refused "${label} refuses a quoted JDK argument file before expansion is disabled" \
    "JDK_JAVA_OPTIONS(@argument-file)" "/private-args"

  for options in '--module-path @@ordinary' '--class-path "@@ordinary"' \
    '--disable-@files --module-path "@ordinary"'; do
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "JDK_JAVA_OPTIONS=${options}" --
    expect_java "${label} preserves non-expanding JDK options ${options}" "JAVA_TOOL_OPTIONS=<unset>
JDK_JAVA_OPTIONS=${options}
${launch_args}"
  done

  new_case
  mkdir -p "${plugin_dir}"
  readable_path=$'readable\033\n'${bidi_override}'name.jar'
  printf 'jar' > "${plugin_dir}/${readable_path}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_java "${label} tests readable entries by their original path bytes" "${options_unset}
${launch_args}"
  control_path=$'dangling\033\n'${bidi_override}'name.jar'
  ln -s "${case_dir}/absent.jar" "${plugin_dir}/${control_path}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} escapes terminal controls and newlines in failed entry paths" \
    "dangling?????name.jar" "${bidi_override}"

  real_tr="$(command -v tr)"
  real_awk="$(command -v awk)"
  real_find="$(command -v find)"
  cat > "${fake_bin}/tr" <<'TR'
#!/bin/sh
if [ "${FORMAT_FAILURE:-}" = path ] && [ "${2:-}" = ' -~' ]; then
  printf 'discarded-path-partial-output\n'
  printf 'path formatter stderr\033\n' >&2
  exit 17
fi
exec "${REAL_TR}" "$@"
TR
  cat > "${fake_bin}/awk" <<'AWK'
#!/bin/sh
case "${INSPECTION_FAILURE:-}:$1:${2:-}" in
  inherited:*'for (name in ENVIRON)'*|jvm:-v:argument_files=*)
    printf 'discarded-inspection-partial-output\n'
    printf 'inspection stderr includes %s\n' "${UNRELATED_VALUE}" >&2
    exit 17
    ;;
esac
if [ "${FORMAT_FAILURE:-}" = preview ] && [ "$1" = -v ]; then
  dd bs=1024 count=16 >/dev/null 2>/dev/null
  printf 'discarded-preview-partial-output\n'
  printf 'preview formatter stderr\033\n' >&2
  exit 17
fi
exec "${REAL_AWK}" "$@"
AWK
  cat > "${fake_bin}/find" <<'FIND'
#!/bin/sh
case "${FIND_CASE:-}" in
  silent) exit 17 ;;
  native-error)
    "${REAL_FIND}" "$@"
    printf 'native traversal stderr\033\n\001could not render a permission path\n' >&2
    exit 17
    ;;
  long-stream)
    "${REAL_AWK}" 'BEGIN { for (i = 1; i <= 32000; i++) printf "/denied/entry-%05d\n", i }' || exit 17
    "${REAL_FIND}" "$@"
    : > "${FIND_DRAINED}"
    exit 17
    ;;
  held-scan|held-scan-failure)
    : > "${SCAN_STARTED}"
    attempt=0
    while [ ! -f "${SCAN_RELEASED}" ]; do
      [ "${attempt}" -lt 200 ] || exit 17
      attempt=$((attempt + 1))
      sleep 0.05
    done
    if [ "${FIND_CASE}" = held-scan-failure ]; then
      : > "${SCAN_FAILED}"
      exit 17
    fi
    exec "${REAL_FIND}" "$@"
    ;;
  deadline)
    trap '' TERM
    # Keep the deadline test independent of any output pipes the helper might hold open.
    sleep 10 </dev/null >/dev/null 2>&1 &
    helper_pid=$!
    printf '%s %s\n' "$$" "${helper_pid}" > "${SCAN_PIDS}"
    wait "${helper_pid}"
    ;;
  *) exec "${REAL_FIND}" "$@" ;;
esac
FIND
  chmod 0755 "${fake_bin}/tr" "${fake_bin}/awk" "${fake_bin}/find"
  tool_paths=("REAL_TR=${real_tr}" "REAL_AWK=${real_awk}" "REAL_FIND=${real_find}")

  for phase in inherited jvm; do
    case "${phase}" in
      inherited) expected_inspection_error='could not inspect inherited Spring Boot loader setting names' ;;
      jvm) expected_inspection_error='could not inspect inherited JVM option tokens' ;;
    esac
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" \
      "INSPECTION_FAILURE=${phase}" UNRELATED_VALUE=private-inspection-sentinel \
      JAVA_TOOL_OPTIONS=-Dtrace.fixture=private-inspection-sentinel --
    expect_refused "${label} refuses ${phase} inspection failure without printing values" \
      "" "" "opencop-entrypoint: ${expected_inspection_error}"
  done

  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" FORMAT_FAILURE=path --
  expect_refused "${label} discards partial output from a failed path renderer" \
    "details=[] status=[could not render a permission path]" "discarded-path-partial-output"

  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" FIND_CASE=silent --
  silent_scan_details='details=[] status=[permission scan did not complete]'
  silent_scan_summary="(up to 5 details plus failure status): ${silent_scan_details}"
  expect_refused "${label} refuses a silent traversal failure" "${silent_scan_details}"
  fixture_user="uid ${fixture_uid}"
  if fixture_name=$(env -i PATH="${system_path}" "${system_id}" -un 2>/dev/null) &&
    [[ -n "${fixture_name}" && "${fixture_name}" != "${fixture_uid}" ]]; then
    fixture_user="${fixture_name} (${fixture_user})"
  fi
  silent_scan_refusal="opencop-entrypoint: plugin directory access check failed for ${fixture_user} ${silent_scan_summary}"
  expect_refused "${label} reports scan start and one bounded refusal for a silent traversal failure" \
    "" "" "${scan_start}
${silent_scan_refusal}"

  cat > "${fake_bin}/id" <<'ID'
#!/bin/sh
if [ "$1" = -un ]; then
  printf 'unavailable-name'
  exit 1
fi
exec "${REAL_ID}" "$@"
ID
  chmod 0755 "${fake_bin}/id"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" \
    FIND_CASE=silent "REAL_ID=${system_id}" --
  expect_refused "${label} reports only a numeric identity when name lookup fails" \
    "" "unavailable-name" "${scan_start}
opencop-entrypoint: plugin directory access check failed for uid ${fixture_uid} ${silent_scan_summary}"
  rm "${fake_bin}/id"

  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" FIND_CASE=native-error --
  expect_refused "${label} keeps a denied path with a fixed scan status" \
    "details=[\"$(quote_detail "${plugin_dir}")/dangling?????name.jar\"] status=[permission scan did not complete]" \
    "native traversal stderr"

  drained_marker="${case_dir}/find-drained"
  expected_preview='details=["/denied/entry-00001", "/denied/entry-00002", "/denied/entry-00003", "/denied/entry-00004", "/denied/entry-00005"]'
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" \
    FIND_CASE=long-stream "FIND_DRAINED=${drained_marker}" FORMAT_FAILURE=path --
  expect_refused "${label} bounds the preview and keeps both later failure statuses" \
    "${expected_preview} status=[permission scan did not complete, could not render a permission path]" "entry-00006"
  if [[ -f "${drained_marker}" ]]; then
    pass "${label} drains path records after the preview fills"
  else
    fail "${label} drains path records after the preview fills"
  fi

  rm -f "${drained_marker}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" \
    FIND_CASE=long-stream "FIND_DRAINED=${drained_marker}" FORMAT_FAILURE=preview --
  expect_refused "${label} discards partial output and refuses when the preview formatter fails" \
    "" "discarded-preview-partial-output" "${scan_start}
opencop-entrypoint: could not format the plugin directory access diagnostics"
  if [[ -f "${drained_marker}" ]]; then
    pass "${label} drains path records after the preview formatter fails"
  else
    fail "${label} drains path records after the preview formatter fails"
  fi

  new_case
  mkdir -p "${plugin_dir}"
  # Shorten only the fixture's deadline. Run the real GNU timeout and check the raw stderr,
  # including the absence of Bash's killed-command dump.
  sed "s|^  ${fixture_timeout} --signal=KILL 30s |  ${fixture_timeout} --signal=KILL 1s |" \
    "${entrypoint}" > "${entrypoint}.short"
  if ! grep -qF "  ${fixture_timeout} --signal=KILL 1s " "${entrypoint}.short"; then
    fail "${label} could not shorten the fixture deadline"
  else
    mv "${entrypoint}.short" "${entrypoint}"
    scan_pid_file="${case_dir}/scan-pids"
    run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" \
      FIND_CASE=deadline "SCAN_PIDS=${scan_pid_file}" --
    expect_refused "${label} refuses a held scan at the deadline" "" "" "${scan_start}
opencop-entrypoint: plugin directory access check aborted or exceeded its deadline; inspect the plugin mount and retry startup."
    # Orphaned zombies may remain briefly on CI. Only a live process can keep scanning.
    if ! read -r scan_pid helper_pid 2>/dev/null < "${scan_pid_file}" ||
      [[ ! "${scan_pid}" =~ ^[1-9][0-9]*$ || ! "${helper_pid}" =~ ^[1-9][0-9]*$ ]]; then
      fail "${label} could not read both deadline fixture PIDs"
    elif ! scan_processes="$(ps -A -o pid,stat)"; then
      fail "${label} could not list process states after the deadline"
    else
      live_processes="$(awk -v scan="${scan_pid}" -v helper="${helper_pid}" \
        '($1 == scan || $1 == helper) && $2 !~ /^Z/ { print }' <<< "${scan_processes}")"
      if [[ -n "${live_processes}" ]]; then
        fail "${label} deadline left live processes (scan PID ${scan_pid}, helper PID ${helper_pid})" \
          "${live_processes}"
      else
        pass "${label} terminates the held scan and its helper at the deadline"
      fi
    fi
  fi

  new_case
  mkdir -p "${plugin_dir}"
  # Simulate a timeout wrapper that cannot invoke its child.
  sed "s|^  ${fixture_timeout} --signal=KILL 30s |  /bin/sh -c 'exit 126' timeout |" \
    "${entrypoint}" > "${entrypoint}.broken"
  mv "${entrypoint}.broken" "${entrypoint}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" "${tool_paths[@]}" --
  expect_refused "${label} refuses when the check cannot start" "" "" \
    "opencop-entrypoint: could not run the plugin directory access check (exit 126); check the service image."

  for find_case in held-scan held-scan-failure; do
    new_case
    mkdir -p "${plugin_dir}"
    scan_started="${case_dir}/scan-started"
    scan_released="${case_dir}/scan-released"
    scan_failed="${case_dir}/scan-failed"
    read -r -a shell_words <<< "${shell}"
    name="${label} logs scan start and exits 143 after TERM during ${find_case}"
    expected_stop_diagnostic="${scan_start}"
    if [[ "${find_case}" == held-scan-failure ]]; then
      expected_stop_diagnostic="${scan_start}
${silent_scan_refusal}"
    fi
    # Shell wait returns 143 for both exit 143 and direct signal termination.
    if python3 - "${scan_started}" "${scan_released}" "${stderr_file}" "${scan_start}" \
      "${expected_stop_diagnostic}" \
      env -i PATH="${fixture_path}" JAVA_RECORD="${record}" \
      ENTRYPOINT_TEST_APP_JAR="${app_dir}/app.jar" ENTRYPOINT_TEST_PLUGIN_DIR="${plugin_dir}" \
      OPENCOP_PLUGIN_DIR="${plugin_dir}" "${tool_paths[@]}" FIND_CASE="${find_case}" \
      SCAN_STARTED="${scan_started}" SCAN_RELEASED="${scan_released}" SCAN_FAILED="${scan_failed}" \
      "${shell_words[@]}" "${entrypoint}" 2> "${stderr_file}" <<'PY'
from pathlib import Path
import subprocess
import sys
import time

started, released, stderr = map(Path, sys.argv[1:4])
marker = (sys.argv[4] + "\n").encode()
expected_stop_diagnostic = (sys.argv[5] + "\n").encode()
with subprocess.Popen(sys.argv[6:]) as launcher:
    try:
        for _ in range(100):
            if started.is_file():
                break
            if launcher.poll() is not None:
                sys.exit("launcher exited before the scan started")
            time.sleep(0.05)
        else:
            sys.exit("permission scan did not start")

        if launcher.poll() is not None or stderr.read_bytes() != marker:
            sys.exit("expected only the scan-start marker while the scan was held")

        launcher.terminate()
        released.touch()
        status = launcher.wait(timeout=10)
        if status != 143:
            sys.exit(f"launcher exit status {status} (expected 143)")
        if stderr.read_bytes() != expected_stop_diagnostic:
            sys.exit("unexpected diagnostic after releasing the scan during shutdown")
    finally:
        released.touch()
        if launcher.poll() is None:
            launcher.kill()
PY
    then
      if [[ -s "${record}" ]]; then
        fail "${name}: Java started" "$(cat "${record}")"
      elif [[ "${find_case}" == held-scan-failure && ! -f "${scan_failed}" ]]; then
        fail "${name}: the released scan did not reach its failure"
      else
        pass "${name}"
      fi
    else
      fail "${name}" "$(cat "${stderr_file}")"
    fi
  done
  rm "${fake_bin}/tr" "${fake_bin}/awk" "${fake_bin}/find"

  new_case
  segment="$(printf '%0160d' 0)"
  long_parent="${plugin_dir}/${segment}/${segment}/${segment}"
  mkdir -p "${long_parent}"
  printf 'jar' > "${long_parent}/readable.jar"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_java "${label} checks a long readable path in full" "${options_unset}
${launch_args}"
  ln -s "${case_dir}/absent.jar" "${long_parent}/hidden-path-tail.jar"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} caps the displayed path but tests the original" \
    "$(quote_detail "${long_parent:0:397}")..." "hidden-path-tail"

  new_case
  segment="$(printf '%0120d' 0)"
  boundary_parent="${plugin_dir}/${segment}/${segment}"
  mkdir -p "${boundary_parent}"
  boundary_prefix="${boundary_parent}/$(printf '%0*d' "$((396 - ${#boundary_parent}))" 0)"
  ln -s "${case_dir}/absent.jar" "${boundary_prefix}eq!"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} preserves the final bytes of a 400-byte path detail" \
    "details=[\"$(quote_detail "${boundary_prefix}")eq!\"] status=[]"
  rm "${boundary_prefix}eq!"
  ln -s "${case_dir}/absent.jar" "${boundary_prefix}over"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expect_refused "${label} adds an ellipsis to a 401-byte path detail" \
    "details=[\"$(quote_detail "${boundary_prefix}")...\"] status=[]"

  new_case
  mkdir -p "${plugin_dir}"
  spoof_name='deny-"quoted\path"] status=[permission scan did not complete'
  ln -s "${case_dir}/absent.jar" "${plugin_dir}/${spoof_name}"
  run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
  expected_spoof='deny-\"quoted\\path\"] status=[permission scan did not complete'
  expect_refused "${label} quotes path details separately from actual status" \
    "details=[\"$(quote_detail "${plugin_dir}")/${expected_spoof}\"] status=[]"

  # --- Process-user access ---------------------------------------------------------------------
  permission_cases=(unreadable-directory unsearchable-directory unreadable-archive symlink-root-unreadable-archive
    unsearchable-subdirectory unsearchable-linked-directory traversal-plain-directory
    traversal-newline-directory)
  for permission_case in "${permission_cases[@]}"; do
    new_case
    # Give the unprivileged fixture user access before applying each deliberate denial.
    mkdir -m 0755 "${plugin_dir}" "${plugin_dir}/nested"
    printf 'jar' > "${plugin_dir}/typeahead.jar"
    chmod 0644 "${app_dir}/app.jar" "${plugin_dir}/typeahead.jar"
    expected_fragment="plugin directory access check failed"
    forbidden_fragment=""
    case "${permission_case}" in
      unreadable-directory)
        chmod 0111 "${plugin_dir}"
        expected_fragment="is not readable and searchable"
        ;;
      unsearchable-directory)
        chmod 0644 "${plugin_dir}"
        expected_fragment="is not readable and searchable"
        ;;
      unreadable-archive)
        chmod 0200 "${plugin_dir}/typeahead.jar"
        ;;
      symlink-root-unreadable-archive)
        target_dir="${case_dir}/symlink-target"
        descendant_target="${case_dir}/descendant-target"
        mv "${plugin_dir}" "${target_dir}"
        chmod 0000 "${target_dir}/typeahead.jar"
        ln -s "${target_dir}" "${plugin_dir}"
        mkdir -m 0755 "${descendant_target}"
        printf 'jar' > "${descendant_target}/outside.jar"
        chmod 0000 "${descendant_target}/outside.jar"
        ln -s "${descendant_target}" "${target_dir}/linked-dir"
        expected_fragment="details=[\"$(quote_detail "${plugin_dir}")/typeahead.jar\"] status=[]"
        forbidden_fragment="outside.jar"
        ;;
      unsearchable-subdirectory)
        chmod 0644 "${plugin_dir}/nested"
        ;;
      traversal-plain-directory|traversal-newline-directory)
        dirname=denied
        if [[ "${permission_case}" == traversal-newline-directory ]]; then
          dirname=$'prefix\ncould not render a permission path\nsuffix'
          expected_fragment='prefix?could not render a permission path?suffix'
        else
          expected_fragment="$(quote_detail "${plugin_dir}")/denied"
        fi
        mkdir -m 0755 "${plugin_dir}/${dirname}"
        touch "${plugin_dir}/${dirname}/child"
        chmod 0644 "${plugin_dir}/${dirname}/child"
        chmod 0000 "${plugin_dir}/${dirname}"
        forbidden_fragment="status=[permission scan did not complete,"
        ;;
      unsearchable-linked-directory)
        target_dir="${case_dir}/outside-plugin-dir"
        mkdir -p "${target_dir}"
        chmod 0444 "${target_dir}"
        ln -s "${target_dir}" "${plugin_dir}/linked-dir"
        expected_fragment="$(quote_detail "${plugin_dir}")/linked-dir"
        ;;
    esac
    name="${label} refuses ${permission_case//-/ } for the process user"
    if [[ "${fixture_uid}" -ne 0 ]]; then
      run_entrypoint "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}" --
      expected_identity="${fixture_user}"
    elif [[ ${#unprivileged[@]} -gt 0 ]]; then
      run_unprivileged "${shell}" "OPENCOP_PLUGIN_DIR=${plugin_dir}"
      expected_identity="nobody (uid $(env -i PATH="${nobody_path}" id -u nobody))"
      name="${name} (as nobody)"
    else
      skip "${name}: running as root without an unprivileged user"
      chmod -R u+rwx "${case_dir}"
      continue
    fi
    exact_stderr=
    if [[ "${expected_fragment}" == "is not readable and searchable" ]]; then
      exact_stderr="opencop-entrypoint: ${plugin_dir} is not readable and searchable by ${expected_identity}; fix the host directory's ownership or permissions."
    fi
    expect_refused "${name}" "${expected_fragment}" "${forbidden_fragment}" "${exact_stderr}"
    case "${permission_case}" in
      traversal-*-directory)
        expect_refused "${label} reports the incomplete scan in ${permission_case}" \
          "status=[permission scan did not complete]" "${forbidden_fragment}"
        ;;
      unsearchable-linked-directory)
        expect_refused "${label} reports the actual process user" \
          "plugin directory access check failed for ${expected_identity}"
        ;;
    esac
    chmod -R u+rwx "${case_dir}"
  done
done

echo
echo "${total} cases, ${skipped} skipped, shells: ${shells[*]}"
if [[ "${failed}" -ne 0 ]] || { "${require_image_shells}" && [[ "${skipped}" -ne 0 ]]; }; then
  echo "service-entrypoint tests FAILED" >&2
  exit 1
fi
echo "service-entrypoint tests passed"
