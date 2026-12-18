#!/bin/sh
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Checks how plugin modules are bundled into service images and prints what the builds record.
# The checks cover bundle dependency wiring, the base image's recorded plugin set, and expected
# versioned entry names in consuming service JARs. The base image stores the bundle records.
# A consuming service image gets the configured bundle label when the bundle is nonempty.
#
# Usage:
#   check-plugin-wiring.sh checkout <repository-root> [<record-dir>]
#       Checks the checkout's wiring: every plugin module is listed in the plugin bundle
#       (plugins/bundle/pom.xml) and every bundle entry is a plugin module; the bundle and its
#       plugins declare sdk.version; a plugin with ITs declares Failsafe; every consuming service
#       carries the generic bundle profile and declares bundled dependencies through it; no
#       other module declares a bundled plugin dependency. Prints "<artifactId> <version>" for
#       each bundled plugin. The base image's build passes <record-dir>, where this also writes
#       that list to bundled-plugins.txt and the plugin digest to plugins-digest.txt for the
#       service checks.
#       Every plugin module is bundled: wiring an open plugin, one the open-source tree keeps,
#       isn't supported yet.
#   check-plugin-wiring.sh fresh-base <base-build-dir> <repository-root>
#       Checks that the base image recorded the checkout's plugin set: the plugin modules, their
#       versions and the bundle pom, not their source. The service Dockerfile runs it on the base
#       each build actually uses, so a service never builds on a base from another plugin set,
#       but plugin source edits still need --build-base.
#   check-plugin-wiring.sh service <base-build-dir> <service-module> <service-jar>
#       Checks a packaged service JAR, on a base fresh-base has accepted, so the base holds
#       bundled-plugins.txt. For a consuming service, checks that
#       <base-build-dir>/<service-module>/pom.xml carries the bundle profile and that the
#       packaged JAR contains BOOT-INF/lib/<artifactId>-<version>.jar for each recorded plugin.
#   check-plugin-wiring.sh consumers
#       Prints the services that consume the build-time plugin bundle, one per line.
#   check-plugin-wiring.sh digest <repository-root>
#       Prints a digest of the plugin modules with their versions, and the bundle pom. Source edits
#       inside a plugin module don't change it.
#
# A tree without plugin modules or a bundle, like the open-source tree, passes as long as every
# consuming service carries the profile and the base image was built with plugin support.
#
# The base stores its records instead of recomputing them from <base-build-dir>, because they also
# mark a base built with plugin support. A tree without plugins and a base from before plugin
# modules give the same empty plugin set, but that base's sdk can still hold a plugin's classes,
# which every service image would then ship. Only the missing record catches it.
#
# It runs in build stages with only a POSIX shell, the basic text tools and unzip (BusyBox's on
# Alpine, dash and Info-ZIP on the Ubuntu base) and no network, so it reads
# poms with awk rather than an XML parser: only the elements the plugin convention uses, and always
# through strip_xml_comments.
set -eu

script_dir="$(cd "$(dirname "$0")" && pwd)"
. "$script_dir/plugin-modules-lib.sh"
# The bundle's directory, relative to the repository root.
bundle_dir="$plugins_dir/$plugin_bundle"
# The base image's records, written by "checkout" and read by the service checks.
plugin_manifest=bundled-plugins.txt
plugin_digest_record=plugins-digest.txt
# Each service that consumes the build-time plugin bundle carries the bundle profile.
consuming_services="core"

errors=0
fail() {
  echo "plugin wiring: $*" >&2
  errors=1
}

# plugin_dependencies <pom>: one "<artifactId> <scope> <where>" line per plugin-group dependency
# the pom declares, where <where> is "direct" or "profile:<id>" and a missing scope reads as
# compile, followed by "optional" when the dependency is optional. Maven trims <optional> and
# reads it case-insensitively, so any value but a plain false counts as optional. Dependency
# management and exclusions never count.
plugin_dependencies() {
  strip_xml_comments "$1" | awk -v group="$plugin_group_id" '
    function text(tag,   value) {
      value = $0
      sub(".*<" tag ">", "", value)
      sub("</" tag ">.*", "", value)
      return value
    }
    /<profile>/ { in_profile = 1; profile_id = "" }
    in_profile && !dependency && profile_id == "" && /<id>/ { profile_id = text("id") }
    /<dependencyManagement>/ { managed = 1 }
    /<exclusions>/ { excluded = 1 }
    /<\/exclusions>/ { excluded = 0; next }
    excluded { next }
    /<dependency>/ {
      dependency = 1
      dependency_group = ""
      dependency_artifact = ""
      dependency_scope = ""
      dependency_optional = ""
    }
    dependency && /<groupId>/ { dependency_group = text("groupId") }
    dependency && /<artifactId>/ { dependency_artifact = text("artifactId") }
    dependency && /<scope>/ { dependency_scope = text("scope") }
    dependency && /<optional>/ {
      dependency_optional = tolower(text("optional"))
      gsub(/^[ \t\r]+|[ \t\r]+$/, "", dependency_optional)
      dependency_optional = (dependency_optional == "false" ? "" : "true")
    }
    /<\/dependency>/ {
      if (dependency && !managed && dependency_group == group) {
        print dependency_artifact, (dependency_scope == "" ? "compile" : dependency_scope), \
          (in_profile ? "profile:" profile_id : "direct") \
          (dependency_optional == "true" ? " optional" : "")
      }
      dependency = 0
    }
    # Closing tags last, so a dependency on the same line as its profile or dependency
    # management still counts as inside it.
    /<\/profile>/ { in_profile = 0 }
    /<\/dependencyManagement>/ { managed = 0 }
  '
}

# bundle_profile_activation <pom>: the <activation> block of the pom's bundle profile, with the
# whitespace between tags removed, as Maven trims values, but whitespace inside a value kept, or
# nothing when the pom has no bundle profile.
bundle_profile_activation() {
  strip_xml_comments "$1" | awk -v id="$plugin_bundle" '
    function text(tag,   value) {
      value = $0
      sub(".*<" tag ">", "", value)
      sub("</" tag ">.*", "", value)
      return value
    }
    /<profile>/ { in_profile = 1; profile_id = ""; activation = "" }
    in_profile && /<activation>/ { in_activation = 1 }
    in_profile && !in_activation && profile_id == "" && /<id>/ { profile_id = text("id") }
    in_activation {
      line = $0
      gsub(/^[ \t\r]+|[ \t\r]+$/, "", line)
      gsub(/>[ \t\r]+/, ">", line)
      gsub(/[ \t\r]+</, "<", line)
      activation = activation line
    }
    in_activation && /<\/activation>/ { in_activation = 0 }
    /<\/profile>/ {
      if (in_profile && profile_id == id) {
        sub(/.*<activation>/, "<activation>", activation)
        sub(/<\/activation>.*/, "</activation>", activation)
        print activation
      }
      in_profile = 0
    }
  '
}

# A consuming service declares the build-time bundle at runtime scope in its own profile.
# The profile activates when the bundle pom exists.
bundle_in_profile="$plugin_bundle runtime profile:$plugin_bundle"
bundle_activation="<activation><file><exists>\${basedir}/../$bundle_dir/pom.xml</exists></file></activation>"

has_plugin_profile() {
  [ "$(bundle_profile_activation "$1")" = "$bundle_activation" ] \
    && contains_line "$(plugin_dependencies "$1")" "$bundle_in_profile"
}

# pom_property <pom> <name>: the value of the pom's <name> property, read inside <properties>.
pom_property() {
  [ -f "$1" ] || return 0
  strip_xml_comments "$1" | awk -v name="$2" '
    /<properties>/ { in_properties = 1 }
    /<\/properties>/ { in_properties = 0 }
    in_properties && index($0, "<" name ">") {
      value = $0
      sub(".*<" name ">", "", value)
      sub("</" name ">.*", "", value)
      print value
      exit
    }
  '
}

# plugin_names <root>: the plugin modules' directory names under $plugins_dir, which are their
# artifactIds, one per line.
plugin_names() {
  local paths
  paths="$(sh "$script_dir/list-plugin-modules.sh" "$1")" || exit 1
  printf '%s\n' "$paths" | sed "s|^$plugins_dir/||"
}

contains_line() {
  printf '%s\n' "$1" | grep -qxF "$2"
}

is_consuming_service() {
  local consumer
  for consumer in $consuming_services; do
    [ "$consumer" != "$1" ] || return 0
  done
  return 1
}

# require_plugin_profile <module> <pom>
require_plugin_profile() {
  has_plugin_profile "$2" \
    || fail "$1/pom.xml lacks the generic $plugin_bundle profile: a profile with id $plugin_bundle, activated only when \${basedir}/../$bundle_dir/pom.xml exists, that adds the $plugin_group_id:$plugin_bundle pom at runtime scope"
}

# read_bundle <root>: sets bundled, the plugin artifactIds the bundle lists, one per line (none
# without a bundle). Each entry must reach a service as Maven passes dependencies on: listed in the
# bundle's own dependencies, at compile or runtime scope, and not optional.
read_bundle() {
  local bundle_pom entries plugin scope where optional
  bundle_pom="$1/$bundle_dir/pom.xml"
  bundled=""
  [ -f "$bundle_pom" ] || return 0
  entries="$(plugin_dependencies "$bundle_pom")"
  while read -r plugin scope where optional; do
    [ -n "$plugin" ] || continue
    case "$scope" in
      compile | runtime) ;;
      *) fail "$bundle_dir/pom.xml lists $plugin at $scope scope, which Maven doesn't pass on to a service: list it at compile or runtime scope, or with no scope" ;;
    esac
    [ "$where" = direct ] \
      || fail "$bundle_dir/pom.xml lists $plugin in its ${where#profile:} profile: list each plugin only in the bundle's own dependencies"
    [ -z "$optional" ] \
      || fail "$bundle_dir/pom.xml marks $plugin optional, which Maven doesn't pass on to a service: remove its <optional>"
    bundled="${bundled:+$bundled
}$plugin"
  done <<EOF
$entries
EOF
  [ -n "$bundled" ] || fail "$bundle_dir/pom.xml lists no plugins; list each plugin module in it, or delete it"
}

# check_consumer <root> <module>: bundled plugin dependencies come through the bundle profile.
# Turning it off, as CI's host tests do, packages the service JAR without bundled plugins.
check_consumer() {
  local pom dependencies dependency
  pom="$1/$2/pom.xml"
  require_plugin_profile "$2" "$pom"
  dependencies="$(plugin_dependencies "$pom")"
  for dependency in $(printf '%s\n' "$dependencies" | cut -d ' ' -f 1); do
    [ "$dependency" = "$plugin_bundle" ] \
      || fail "$2/pom.xml depends on $plugin_group_id:$dependency; declare bundled plugin dependencies through $bundle_dir/pom.xml"
  done
  if [ "$(printf '%s\n' "$dependencies" | grep -c "^$plugin_bundle ")" -gt 1 ]; then
    fail "$2/pom.xml takes the plugin bundle more than once; keep only the dependency in its $plugin_bundle profile, at runtime scope"
  fi
}

# check_non_consumer <root> <module>: no other module declares bundled plugin dependencies.
check_non_consumer() {
  local pom dependency
  pom="$1/$2/pom.xml"
  for dependency in $(plugin_dependencies "$pom" | cut -d ' ' -f 1); do
    fail "$2/pom.xml depends on $plugin_group_id:$dependency; bundled plugin dependencies belong to the consuming services ($consuming_services), through the $plugin_bundle profile"
  done
  if strip_xml_comments "$pom" | grep -qF "<id>$plugin_bundle</id>"; then
    fail "$2/pom.xml carries the $plugin_bundle profile; bundled plugin dependencies belong to the consuming services ($consuming_services): remove the profile, or add $2 to consuming_services in scripts/check-plugin-wiring.sh"
  fi
}

# declares_build_plugin <pom> <artifactId>: whether the pom's build binds the plugin, outside
# <pluginManagement>.
declares_build_plugin() {
  strip_xml_comments "$1" | awk -v artifact="$2" '
    /<pluginManagement>/ { managed = 1 }
    /<build>/ { in_build = 1 }
    in_build && !managed && index($0, "<artifactId>" artifact "</artifactId>") { found = 1 }
    /<\/pluginManagement>/ { managed = 0 }
    /<\/build>/ { in_build = 0 }
    END { exit found ? 0 : 1 }
  '
}

# check_plugin_its <root> <plugins>: Failsafe isn't bound by default, so a plugin's ITs run in
# plugin-tests only when its pom declares it.
check_plugin_its() {
  local plugin
  for plugin in $2; do
    [ -d "$1/$plugins_dir/$plugin/src/test" ] || continue
    [ -n "$(find "$1/$plugins_dir/$plugin/src/test" -name '*IT.java' | head -n 1)" ] || continue
    declares_build_plugin "$1/$plugins_dir/$plugin/pom.xml" maven-failsafe-plugin \
      || fail "$plugin has ITs, but its pom doesn't declare maven-failsafe-plugin, so they never run: declare it in $plugins_dir/$plugin/pom.xml"
  done
}

# check_every_plugin_bundled <root> <plugins> <bundled>
check_every_plugin_bundled() {
  local plugin
  for plugin in $2; do
    contains_line "$3" "$plugin" && continue
    if [ -f "$1/$bundle_dir/pom.xml" ]; then
      fail "$plugin isn't wired: list it in $bundle_dir/pom.xml"
    else
      fail "$plugin isn't wired, and $bundle_dir/pom.xml is missing: add the bundle pom, listing $plugin"
    fi
  done
}

# check_bundle_entries <root> <plugins> <bundled>: sets bundled_versions, one
# "<artifactId> <version>" line per bundled plugin. The bundle resolves each plugin at sdk.version,
# and the service check matches each plugin's jar by the version its pom declares, so the two must
# be the same literal.
check_bundle_entries() {
  local sdk_version bundle_version plugin version
  bundled_versions=""
  [ -n "$3" ] || return 0
  sdk_version="$(pom_property "$1/opencop-parent/pom.xml" sdk.version)"
  if [ -z "$sdk_version" ]; then
    fail "opencop-parent/pom.xml declares no sdk.version, which every bundled plugin's version must equal"
    return 0
  fi
  # Services resolve the bundle itself at sdk.version too.
  bundle_version="$(project_field "$1/$bundle_dir/pom.xml" version)"
  [ "$bundle_version" = "$sdk_version" ] \
    || fail "$bundle_dir/pom.xml declares version $bundle_version, but the bundle versions in lockstep with sdk: set it to sdk.version, $sdk_version"
  for plugin in $3; do
    if ! contains_line "$2" "$plugin"; then
      fail "$bundle_dir/pom.xml lists $plugin, but there's no plugin module $plugins_dir/$plugin/ with capability indexes in $plugins_dir/$plugin/$plugin_capability_index_dir"
      continue
    fi
    version="$(project_field "$1/$plugins_dir/$plugin/pom.xml" version)"
    case "$version" in
      '' | *'${'*)
        fail "$plugins_dir/$plugin/pom.xml must declare its own literal <version>, equal to sdk.version"
        continue
        ;;
      "$sdk_version") ;;
      *)
        fail "$plugins_dir/$plugin/pom.xml declares version $version, but plugin modules version in lockstep with sdk: set it to sdk.version, $sdk_version"
        continue
        ;;
    esac
    bundled_versions="$bundled_versions$plugin $version
"
  done
}

# check_checkout <root> [<record-dir>]
check_checkout() {
  local root record_dir plugins module pom
  root="$1"
  record_dir="${2:-}"
  plugins="$(plugin_names "$root")" || exit 1
  read_bundle "$root"
  for module in $consuming_services; do
    check_consumer "$root" "$module"
  done
  # Plugin modules and the bundle sit under $plugins_dir, so every module at the root is host code.
  for pom in "$root"/*/pom.xml; do
    [ -f "$pom" ] || continue
    module="${pom%/pom.xml}"
    module="${module##*/}"
    is_consuming_service "$module" && continue
    check_non_consumer "$root" "$module"
  done
  check_every_plugin_bundled "$root" "$plugins" "$bundled"
  check_plugin_its "$root" "$plugins"
  check_bundle_entries "$root" "$plugins" "$bundled"
  [ "$errors" -eq 0 ] || exit 1

  printf '%s' "$bundled_versions"
  if [ -n "$record_dir" ]; then
    printf '%s' "$bundled_versions" > "$record_dir/$plugin_manifest"
    print_digest "$root" > "$record_dir/$plugin_digest_record"
  fi
}

# check_fresh_base <base-build-dir> <root>
check_fresh_base() {
  local record expected recorded
  record="$1/$plugin_digest_record"
  if [ ! -f "$record" ]; then
    fail "the base image has no $record, so it predates the plugin record; rebuild it with ./docker-build.sh --build-base"
    exit 1
  fi
  expected="$(print_digest "$2")" || exit 1
  recorded="$(cat "$record")"
  [ "$recorded" = "$expected" ] \
    || fail "the base image recorded plugin digest $recorded, but this checkout's plugin modules, their versions and the bundle pom give $expected; rebuild it with ./docker-build.sh --build-base"
  [ "$errors" -eq 0 ] || exit 1
}

# check_service <base-build-dir> <service-module> <service-jar>
check_service() {
  local base_dir service service_jar plugin version member pattern listing list_status
  base_dir="$1"
  service="$2"
  service_jar="$3"
  # Decided by the service's name, not its pom: a consuming service that lost its profile must
  # fail here, because a service-only build reuses a base that never checked its pom.
  is_consuming_service "$service" || return 0
  require_plugin_profile "$service" "$base_dir/$service/pom.xml"
  [ "$errors" -eq 0 ] || exit 1
  [ -f "$base_dir/$bundle_dir/pom.xml" ] || return 0

  while read -r plugin version; do
    [ -n "$plugin" ] || continue
    member="BOOT-INF/lib/$plugin-$version.jar"
    # Both unzip implementations accept backslash escapes for pattern characters. In quiet
    # list mode BusyBox prints no rows for a missing member, while Info-ZIP also exits 11.
    pattern="$(printf '%s\n' "$member" | sed 's/[][\\*?]/\\&/g')"
    list_status=0
    listing="$(LC_ALL=C UNZIP= UNZIPOPT= unzip -lqq "$service_jar" "$pattern" 2>&1)" || list_status=$?
    if [ "$list_status" -ne 0 ] && [ "$list_status" -ne 11 ]; then
      printf '%s\n' "$listing" >&2
      fail "cannot list $service_jar"
      exit 1
    fi
    # BusyBox strips unsafe leading path segments before applying the member filter.
    if printf '%s\n' "$listing" | grep -q '^unzip: removing leading '; then
      fail "cannot list $service_jar without rewriting archive member names"
      exit 1
    fi
    if [ "$list_status" -eq 11 ] || [ -z "$listing" ]; then
      fail "$service's packaged JAR lacks $member, though the base image bundles $plugin; check the $plugin_bundle profile in $service/pom.xml"
    fi
  done < "$base_dir/$plugin_manifest"
  [ "$errors" -eq 0 ] || exit 1
}

# print_digest <root>
print_digest() {
  local plugins digest plugin
  plugins="$(plugin_names "$1")" || exit 1
  digest="$(
    {
      for plugin in $plugins; do
        echo "$plugin $(project_field "$1/$plugins_dir/$plugin/pom.xml" version)"
      done
      echo "--"
      if [ -f "$1/$bundle_dir/pom.xml" ]; then
        cat "$1/$bundle_dir/pom.xml"
      fi
    } | sha256 | cut -d ' ' -f 1
  )"
  # Without a hash tool the pipeline still succeeds, with an empty digest.
  case "$digest" in
    '' | *[!0-9a-f]*)
      echo "plugin wiring: cannot compute the plugin digest; install sha256sum or shasum" >&2
      exit 1
      ;;
  esac
  echo "$digest"
}

sha256() {
  if command -v sha256sum > /dev/null 2>&1; then sha256sum; else shasum -a 256; fi
}

case "${1:-}" in
  checkout) check_checkout "$2" "${3:-}" ;;
  fresh-base) check_fresh_base "$2" "$3" ;;
  service) check_service "$2" "$3" "$4" ;;
  consumers) printf '%s\n' $consuming_services ;;
  digest) print_digest "$2" ;;
  *)
    echo "usage: $0 checkout <repository-root> [<record-dir>] | fresh-base <base-build-dir> <repository-root> | service <base-build-dir> <service-module> <service-jar> | consumers | digest <repository-root>" >&2
    exit 2
    ;;
esac
