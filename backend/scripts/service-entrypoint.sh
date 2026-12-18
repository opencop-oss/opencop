#!/bin/sh
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Starts an OpenCOP Java service image.
#
# With OPENCOP_PLUGIN_DIR unset or empty, this is the ordinary `java -jar /app/app.jar`.
#
# OPENCOP_PLUGIN_DIR=/app/plugins, the only supported value, starts the same application through
# Spring Boot's PropertiesLauncher with the directory and the jar and zip archives beneath it
# after the application's own classes and libraries. Host classes and first-result resource
# lookups take precedence. Capability discovery reads all matching indexes, including those in
# external archives, whose code runs with the application's privileges. Deployments mount the
# directory read-only. The archives are read at launch, so changes take effect at recreation.
#
# The plugin launch owns Spring Boot's loader settings. Inherited settings can change the main
# class or class path, including through JVM option files. In particular, _JAVA_OPTIONS takes
# precedence over command-line system properties.
#
# Directory checks follow the selected root and walk descendants physically as the process user.
# Arguments pass through to the application, and exec leaves Java as the signal recipient.
#
# Run it with a shell that passes on environment variables whose names are not shell identifiers,
# such as opencop.db.url: BusyBox ash or Bash with -p. The images name the shell in their
# ENTRYPOINT to retain the service environment and skip inherited Bash startup settings.
set -eu

# If TERM arrives during preflight, exit after the foreground check returns instead of starting Java.
trap 'exit 143' TERM

app_jar=/app/app.jar
plugin_dir=/app/plugins
loader_home=/usr/local/lib/opencop-loader
properties_launcher=org.springframework.boot.loader.launch.PropertiesLauncher
refusal_status=78

fail() {
  printf 'opencop-entrypoint: %s\n' "$*" >&2
  exit "${refusal_status}"
}

if [ -z "${OPENCOP_PLUGIN_DIR:-}" ]; then
  exec java -jar "${app_jar}" "$@"
fi

if [ "${OPENCOP_PLUGIN_DIR}" != "${plugin_dir}" ]; then
  fail "OPENCOP_PLUGIN_DIR must be empty or ${plugin_dir}; mount the plugin directory there instead of setting another path."
fi

# Read actual environment names, since values can contain newlines and credentials. Render
# diagnostic names as printable ASCII so terminal controls cannot change the displayed line.
# Boot looks for LOADER_PATH, loader.path and loader_path and the same spellings of other controls.
inherited=$(LC_ALL=C awk '
  BEGIN {
    for (name in ENVIRON) {
      if (name ~ /^(LOADER_|loader[._])/) {
        gsub(/[^ -~]/, "?", name)
        printf "%s ", name
      }
    }
  }
' 2>/dev/null) || fail "could not inspect inherited Spring Boot loader setting names"
jdk_options_variable=JDK_JAVA_OPTIONS

# Check option-like tokens for loader controls after removing enclosing quotes. Java parses
# the original environment, including operands and invalid option sequences. Active argument-file
# expansion and VM options files could hide controls from this inspection.
jvm_loader_control() {
  LC_ALL=C awk -v argument_files="$1" '
    BEGIN { vm_options_file = "-XX:VMOptionsFile" }
    function check_token() {
      if (token ~ /^-Dloader[.]/) {
        print "-Dloader.*"
        exit
      }
      if (index(token, vm_options_file "=") == 1) {
        print vm_options_file
        exit
      }
      if (argument_files) {
        if (token == "--disable-@files") {
          argument_files = 0
        } else if (token ~ /^@[^@]/) {
          print "@argument-file"
          exit
        }
      }
      token = ""
    }
    {
      for (i = 1; i <= length($0); i++) {
        character = substr($0, i, 1)
        if (character == quote) {
          quote = ""
        } else if (quote == "" && (character == "\047" || character == "\"")) {
          quote = character
        } else if (quote == "" && character ~ /[[:space:]]/) {
          check_token()
        } else {
          token = token character
        }
      }
      if (quote == "") {
        check_token()
      } else {
        token = token "\n"
      }
    }
  '
}

for option_variable in JAVA_TOOL_OPTIONS "${jdk_options_variable}" _JAVA_OPTIONS; do
  eval "options=\${${option_variable}:-}"
  if [ -z "${options}" ]; then
    continue
  fi
  argument_files=0
  if [ "${option_variable}" = "${jdk_options_variable}" ]; then
    argument_files=1
  fi
  control=$(printf '%s\n' "${options}" | jvm_loader_control "${argument_files}" 2>/dev/null) ||
    fail "could not inspect inherited JVM option tokens"
  if [ -n "${control}" ]; then
    inherited="${inherited}${option_variable}(${control}) "
  fi
done
if [ -n "${inherited}" ]; then
  fail "the plugin launch sets Spring Boot's loader settings itself; remove ${inherited% }."
fi

# GNU timeout bounds the mount checks and signals their process group at the deadline.
# Keep check diagnostics on fd 3 and suppress the parent shell's killed-heredoc dump.
permission_status=0
{
  /usr/bin/timeout --signal=KILL 30s /bin/sh -s -- "${plugin_dir}" "${refusal_status}" <<'PERMISSION_CHECK' || permission_status=$?
exec 2>&3 3>&-
set -eu
plugin_dir=$1
refusal_status=$2
fail() {
  printf 'opencop-entrypoint: %s\n' "$*" >&2
  exit "${refusal_status}"
}

# The user the checks ran as. A uid without a passwd entry, such as a deployment's 1000:1000,
# has no name; BusyBox `id -un` then prints the number and fails.
process_user() {
  uid=$(id -u)
  name=$(id -un 2>/dev/null) || name=
  if [ -n "${name}" ] && [ "${name}" != "${uid}" ]; then
    printf '%s (uid %s)' "${name}" "${uid}"
  else
    printf 'uid %s' "${uid}"
  fi
}

if [ ! -e "${plugin_dir}" ]; then
  fail "${plugin_dir} does not exist; mount the configured plugin directory there."
fi
if [ ! -d "${plugin_dir}" ]; then
  fail "${plugin_dir} is not a directory; mount a directory of plugin jars there."
fi
if [ ! -r "${plugin_dir}" ] || [ ! -x "${plugin_dir}" ]; then
  fail "${plugin_dir} is not readable and searchable by $(process_user); fix the host directory's ownership or permissions."
fi

# Follow the command-line root if it is a symlink. The physical walk tests access to
# descendant links without descending through them. Operators own access to linked content.
# Suppress native find errors. A nonzero exit emits a scan-failure record separate
# from the path details.
# find runs its path checks in sequence. Drain their records even when the preview
# fills or its formatter fails.
permission_preview_limit=5
permission_detail_limit=400
permission_truncation_suffix='...'
permission_scan_failure='permission scan did not complete'
permission_path_failure='could not render a permission path'
# Path rendering removes control bytes, reserving this prefix for script statuses.
permission_status_tag=$(printf '\001')
printf '%s\n' 'opencop-entrypoint: checking external plugin directory permissions' >&2
if ! permission_diagnostics=$(
  {
    find -H "${plugin_dir}" -mindepth 1 -exec sh -ec '
  path_failure=$1
  detail_limit=$2
  truncation_suffix=$3
  shift 3
  for entry do
    if [ ! -r "${entry}" ] || { [ -d "${entry}" ] && [ ! -x "${entry}" ]; }; then
      if ! detail=$(printf "%s" "${entry}" | LC_ALL=C tr -c " -~" "?" 2>/dev/null); then
        printf "%s\n" "${path_failure}"
      elif [ "${#detail}" -gt "${detail_limit}" ]; then
        printf "%.$((detail_limit - ${#truncation_suffix}))s%s\n" "${detail}" "${truncation_suffix}"
      else
        printf "%s\n" "${detail}"
      fi
    fi
  done
' sh "${permission_status_tag}${permission_path_failure}" "${permission_detail_limit}" "${permission_truncation_suffix}" {} + 2>/dev/null ||
      printf '%s\n' "${permission_status_tag}${permission_scan_failure}"
  } |
    (
      if ! LC_ALL=C awk -v limit="${permission_preview_limit}" \
        -v scan_failure="${permission_scan_failure}" \
        -v path_failure="${permission_path_failure}" \
        -v status_tag="${permission_status_tag}" '
        function escape(text, escaped, i, c) {
          for (i = 1; i <= length(text); i++) {
            c = substr(text, i, 1)
            if (c == "\\" || c == "\"") escaped = escaped "\\"
            escaped = escaped c
          }
          return escaped
        }
        function emit_status(text) { printf "%s%s", (statuses++ == 0 ? "" : ", "), text }
        $0 == (status_tag scan_failure) { scan_failed = 1; next }
        $0 == (status_tag path_failure) { path_failed = 1; next }
        { gsub(/[^ -~]/, "?") }
        NF && ++shown <= limit {
          printf "%s\"%s\"", (shown == 1 ? "details=[" : ", "), escape($0)
        }
        END {
          if (!shown && !scan_failed && !path_failed) exit
          printf "%s status=[", (shown ? "]" : "details=[]")
          if (scan_failed) emit_status(scan_failure)
          if (path_failed) emit_status(path_failure)
          printf "]"
        }
      ' 2>/dev/null; then
        cat >/dev/null
        exit 1
      fi
    )
); then
  fail "could not format the plugin directory access diagnostics"
fi
if [ -n "${permission_diagnostics}" ]; then
  fail "plugin directory access check failed for $(process_user) (up to ${permission_preview_limit} details plus failure status): ${permission_diagnostics}"
fi

PERMISSION_CHECK
} 3>&2 2>/dev/null
case "${permission_status}" in
  0) ;;
  "${refusal_status}") exit "${refusal_status}" ;; # The check already reported the refusal.
  124|137) fail "plugin directory access check aborted or exceeded its deadline; inspect the plugin mount and retry startup." ;;
  *) fail "could not run the plugin directory access check (exit ${permission_status}); check the service image." ;;
esac

printf 'opencop-entrypoint: selected external plugin directory %s; see application logs for contribution observations\n' \
  "${plugin_dir}" >&2

exec java "-Dloader.home=${loader_home}" "-Dloader.path=BOOT-INF/classes,BOOT-INF/lib,${plugin_dir}" -cp "${app_jar}" "${properties_launcher}" "$@"
