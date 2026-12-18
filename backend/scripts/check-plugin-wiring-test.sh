#!/usr/bin/env bash
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

set -euo pipefail

# check-plugin-wiring-test.sh
# Fixture tests for list-plugin-modules.sh, plugin-modules-lib.sh and check-plugin-wiring.sh.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Executable shims need a trusted, colon-free system scratch path even under root.
scratch_parent="$(cd -P /tmp && pwd -P)"
work_dir="$(mktemp -d "${scratch_parent}/check-plugin-wiring-test.XXXXXX")"
trap 'rm -rf "${work_dir}"' EXIT

failed=0
total=0
case_number=0

new_tree() {
  case_number=$((case_number + 1))
  tree="${work_dir}/tree-${case_number}"
  mkdir -p "${tree}/scripts"
  cp "${SCRIPT_DIR}/list-plugin-modules.sh" "${SCRIPT_DIR}/check-plugin-wiring.sh" \
    "${SCRIPT_DIR}/plugin-modules-lib.sh" "${tree}/scripts/"
  write_parent 1.0.0
}

# write_parent <sdk.version, or "none" to declare none>
write_parent() {
  local sdk_property="<sdk.version>$1</sdk.version>"
  [[ "$1" != none ]] || sdk_property=""
  mkdir -p "${tree}/opencop-parent"
  cat > "${tree}/opencop-parent/pom.xml" <<POM
<project>
  <groupId>com.opencop.core</groupId>
  <artifactId>opencop-parent</artifactId>
  <!-- <sdk.version>0.0.0-decoy</sdk.version> sits outside the properties block. -->
  <properties>
    <!-- <sdk.version>0.0.0-commented</sdk.version> -->
    ${sdk_property}
  </properties>
</project>
POM
}

# write_service <name>
#   <profile: yes|no|compile|noscope|other-path|spaced-path|padded-path|active-by-default>
#   [direct plugin dependency ...]
# "compile" writes the bundle profile with the bundle at compile scope instead of runtime;
# "noscope" leaves the scope out, so Maven uses compile. "other-path" activates the profile on
# another pom's existence, "spaced-path" on a path with a space inside it, "padded-path" on the
# right path with spaces around it, which Maven trims, and "active-by-default" by default.
write_service() {
  local name="$1" profile="$2" scope=runtime
  local exists='${basedir}/../plugins/bundle/pom.xml'
  [[ "${profile}" != spaced-path ]] || { profile=yes; exists='${basedir}/../plugins/ bundle/pom.xml'; }
  [[ "${profile}" != padded-path ]] || { profile=yes; exists="  ${exists}  "; }
  local activation="<file>
          <exists>${exists}</exists>
        </file>"
  shift 2
  [[ "${profile}" != compile ]] || { profile=yes; scope=compile; }
  [[ "${profile}" != noscope ]] || { profile=yes; scope=""; }
  [[ "${profile}" != other-path ]] || { profile=yes; activation="${activation//bundle/other}"; }
  [[ "${profile}" != active-by-default ]] \
    || { profile=yes; activation='<activeByDefault>true</activeByDefault>'; }
  local dependencies="" plugin
  for plugin in "$@"; do
    dependencies+="<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>${plugin}</artifactId>
    </dependency>
"
  done
  local profile_xml=""
  if [[ "${profile}" == yes ]]; then
    profile_xml="<profiles>
    <profile>
      <id>bundle</id>
      <activation>
        ${activation}
      </activation>
      <dependencies>
        <dependency>
          <groupId>com.opencop.plugin</groupId>
          <artifactId>bundle</artifactId>
          <type>pom</type>
          ${scope:+<scope>${scope}</scope>}
        </dependency>
      </dependencies>
    </profile>
  </profiles>"
  fi
  mkdir -p "${tree}/${name}"
  cat > "${tree}/${name}/pom.xml" <<POM
<project>
  <parent>
    <groupId>com.opencop.core</groupId>
    <artifactId>opencop-parent</artifactId>
  </parent>
  <artifactId>${name}</artifactId>
  <dependencies>
    <dependency>
      <groupId>com.opencop.core.sdk</groupId>
      <artifactId>sdk</artifactId>
    </dependency>
    ${dependencies}
  </dependencies>
  ${profile_xml}
</project>
POM
}

# write_plugin <directory under plugins/> [artifactId] [with-indexes: yes|no]
#   [groupId, or "none" to inherit it] [version, or "none" to inherit it]
write_plugin() {
  write_module "plugins/$1" "${2:-$1}" "${@:3}"
}

# write_module <directory, relative to the tree> <artifactId> [with-indexes: yes|no]
#   [groupId, or "none" to inherit it] [version, or "none" to inherit it]
write_module() {
  local directory="$1" artifact_id="$2" indexes="${3:-yes}" group_id="${4:-com.opencop.plugin}"
  local version="${5:-1.0.0}"
  local group_xml="<groupId>${group_id}</groupId>" version_xml="<version>${version}</version>"
  [[ "${group_id}" != none ]] || group_xml=""
  [[ "${version}" != none ]] || version_xml=""
  mkdir -p "${tree}/${directory}"
  if [[ "${indexes}" == yes ]]; then
    mkdir -p "${tree}/${directory}/src/main/resources/META-INF/opencop/integration-capabilities/v1"
  fi
  cat > "${tree}/${directory}/pom.xml" <<POM
<project>
  <parent>
    <groupId>com.opencop.core</groupId>
    <artifactId>opencop-parent</artifactId>
    <version>9.9.9</version>
  </parent>
  ${group_xml}
  <artifactId>${artifact_id}</artifactId>
  ${version_xml}
</project>
POM
}

# write_bundle [plugin ...]: the bundle at version ${bundle_version:-1.0.0}, listing each plugin.
write_bundle() {
  local dependencies="" plugin
  for plugin in "$@"; do
    dependencies+="<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>${plugin}</artifactId>
    </dependency>
"
  done
  write_bundle_xml "<dependencies>
    ${dependencies}
  </dependencies>"
}

# write_bundle_xml <xml>: the bundle at version ${bundle_version:-1.0.0}, with <xml> after its
# packaging, for entries write_bundle can't express.
write_bundle_xml() {
  local bundle_version="${bundle_version:-1.0.0}"
  mkdir -p "${tree}/plugins/bundle"
  cat > "${tree}/plugins/bundle/pom.xml" <<POM
<project>
  <groupId>com.opencop.plugin</groupId>
  <artifactId>bundle</artifactId>
  <version>${bundle_version}</version>
  <packaging>pom</packaging>
  $1
</project>
POM
}

# expect <description> <expected exit> <expected stdout> <expected stderr fragment> <command...>
expect() {
  local description="$1" expected_exit="$2" expected_stdout="$3" expected_stderr="$4"
  shift 4
  total=$((total + 1))
  local actual_exit=0
  "$@" > "${work_dir}/stdout" 2> "${work_dir}/stderr" || actual_exit=$?
  local actual_stdout
  actual_stdout="$(cat "${work_dir}/stdout")"
  if [[ "${actual_exit}" == "${expected_exit}" ]] \
    && [[ "${actual_stdout}" == "${expected_stdout}" ]] \
    && { [[ -z "${expected_stderr}" ]] || grep -qF -- "${expected_stderr}" "${work_dir}/stderr"; }; then
    echo "PASS: ${description}"
  else
    echo "FAIL: ${description}"
    echo "      exit:   expected ${expected_exit}, got ${actual_exit}"
    echo "      stdout: expected '${expected_stdout}', got '${actual_stdout}'"
    echo "      stderr: expected to contain '${expected_stderr}', got '$(cat "${work_dir}/stderr")'"
    failed=$((failed + 1))
  fi
}

checkout() {
  sh "${tree}/scripts/check-plugin-wiring.sh" checkout "${tree}"
}

# --- checkout mode ---

new_tree
write_service core yes
expect "a tree without plugins/, like the open-source tree, passes and bundles nothing" 0 "" "" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
expect "a bundled plugin passes and is listed with its version" 0 "example-plugin 1.0.0" "" checkout

new_tree
write_service core yes example-plugin
write_plugin example-plugin
expect "a plugin that's a direct dependency of a service, with no bundle, fails" 1 "" \
  "core/pom.xml depends on com.opencop.plugin:example-plugin; declare bundled plugin dependencies through plugins/bundle/pom.xml" checkout

new_tree
write_service core yes
write_plugin example-plugin
expect "an unwired plugin without a bundle pom fails" 1 "" \
  "example-plugin isn't wired, and plugins/bundle/pom.xml is missing" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_plugin other-plugin
write_bundle other-plugin
expect "a plugin missing from the bundle fails" 1 "" \
  "example-plugin isn't wired: list it in plugins/bundle/pom.xml" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin undiscovered-plugin
expect "a bundle entry without a plugin module fails" 1 "" \
  "plugins/bundle/pom.xml lists undiscovered-plugin, but there's no plugin module plugins/undiscovered-plugin/ with capability indexes in plugins/undiscovered-plugin/src/main/resources/META-INF/opencop/integration-capabilities/v1" checkout

new_tree
write_service core yes example-plugin
write_plugin example-plugin
write_bundle example-plugin
expect "a bundled plugin that's also a direct dependency of a service fails" 1 "" \
  "core/pom.xml depends on com.opencop.plugin:example-plugin" checkout

new_tree
write_service core yes bundle
write_plugin example-plugin
write_bundle example-plugin
expect "the bundle as a dependency outside its profile as well fails" 1 "" \
  "core/pom.xml takes the plugin bundle more than once" checkout

new_tree
write_service core noscope
expect "a bundle profile that leaves out the runtime scope fails" 1 "" \
  "core/pom.xml lacks the generic bundle profile" checkout

new_tree
write_service core other-path
expect "a bundle profile activated by another pom's existence fails" 1 "" \
  "core/pom.xml lacks the generic bundle profile" checkout

new_tree
write_service core spaced-path
expect "a bundle profile activated by a path with a space inside it fails" 1 "" \
  "core/pom.xml lacks the generic bundle profile" checkout

new_tree
write_service core padded-path
expect "a bundle profile whose path has spaces around it passes" 0 "" "" checkout

new_tree
write_service core active-by-default
expect "a bundle profile active by default fails" 1 "" \
  "core/pom.xml lacks the generic bundle profile" checkout

new_tree
write_service core no
expect "a consuming service without the profile fails (checkout)" 1 "" \
  "core/pom.xml lacks the generic bundle profile: a profile with id bundle" checkout

new_tree
write_service core yes
write_plugin example-plugin renamed-plugin
write_bundle example-plugin
expect "a plugin whose directory doesn't match its artifactId fails" 1 "" \
  "plugin module plugins/example-plugin/ has artifactId 'renamed-plugin'" checkout

new_tree
write_service core yes
write_bundle
expect "an empty bundle fails" 1 "" "plugins/bundle/pom.xml lists no plugins" checkout

new_tree
write_service core yes
write_plugin example-plugin example-plugin yes com.opencop.plugin none
write_bundle example-plugin
expect "a bundled plugin that inherits its version fails" 1 "" \
  "plugins/example-plugin/pom.xml must declare its own literal <version>" checkout

new_tree
write_service core yes
write_plugin example-plugin example-plugin yes com.opencop.plugin '${sdk.version}'
write_bundle example-plugin
expect "a bundled plugin with a property version fails" 1 "" \
  "plugins/example-plugin/pom.xml must declare its own literal <version>" checkout

new_tree
write_service core yes
write_plugin example-plugin
bundle_version=2.0.0 write_bundle example-plugin
expect "a bundle whose version isn't sdk.version fails" 1 "" \
  "plugins/bundle/pom.xml declares version 2.0.0, but the bundle versions in lockstep with sdk: set it to sdk.version, 1.0.0" checkout

new_tree
write_service core yes
write_plugin example-plugin example-plugin yes com.opencop.plugin 2.0.0
write_bundle example-plugin
expect "a bundled plugin whose version isn't sdk.version fails" 1 "" \
  "plugins/example-plugin/pom.xml declares version 2.0.0, but plugin modules version in lockstep with sdk: set it to sdk.version, 1.0.0" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
write_parent none
expect "bundled plugins without an sdk.version fail" 1 "" \
  "opencop-parent/pom.xml declares no sdk.version" checkout

new_tree
write_service core compile
expect "a consuming service whose profile adds the bundle at compile scope fails" 1 "" \
  "core/pom.xml lacks the generic bundle profile" checkout

new_tree
write_service core yes
write_service websocket no example-plugin
write_plugin example-plugin
write_bundle example-plugin
expect "a service that takes no plugins fails on a plugin dependency" 1 "" \
  "websocket/pom.xml depends on com.opencop.plugin:example-plugin; bundled plugin dependencies belong to the consuming services (core)" checkout

new_tree
write_service core yes
write_service websocket yes
expect "a service that takes no plugins fails on the bundle profile" 1 "" \
  "websocket/pom.xml carries the bundle profile; bundled plugin dependencies belong to the consuming services (core)" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
mkdir -p "${tree}/plugins/example-plugin/src/test/java/example"
: > "${tree}/plugins/example-plugin/src/test/java/example/ExampleIT.java"
expect "a plugin with ITs but no Failsafe fails" 1 "" \
  "example-plugin has ITs, but its pom doesn't declare maven-failsafe-plugin" checkout
python3 - "${tree}/plugins/example-plugin/pom.xml" <<'PY'
import sys

path = sys.argv[1]
with open(path) as pom:
    text = pom.read()
plugin = "<build><plugins><plugin><artifactId>maven-failsafe-plugin</artifactId></plugin></plugins></build>"
with open(path, "w") as pom:
    pom.write(text.replace("</project>", plugin + "\n</project>"))
PY
expect "a plugin with ITs that declares Failsafe passes" 0 "example-plugin 1.0.0" "" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
mkdir -p "${tree}/plugins/example-plugin/src/test/java/example"
: > "${tree}/plugins/example-plugin/src/test/java/example/ExampleIT.java"
python3 - "${tree}/plugins/example-plugin/pom.xml" <<'PY'
import sys

path = sys.argv[1]
with open(path) as pom:
    text = pom.read()
unbound = (
    "<build><pluginManagement><plugins><plugin>"
    "<artifactId>maven-failsafe-plugin</artifactId>"
    "</plugin></plugins></pluginManagement></build>\n"
    "<!-- <artifactId>maven-failsafe-plugin</artifactId> -->"
)
with open(path, "w") as pom:
    pom.write(text.replace("</project>", unbound + "\n</project>"))
PY
expect "Failsafe only in plugin management or a comment doesn't count" 1 "" \
  "example-plugin has ITs, but its pom doesn't declare maven-failsafe-plugin" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
mkdir -p "${tree}/plugins/example-plugin/src/test/java/example"
: > "${tree}/plugins/example-plugin/src/test/java/example/ExampleIT.java"
python3 - "${tree}/plugins/example-plugin/pom.xml" <<'PY'
import sys

path = sys.argv[1]
with open(path) as pom:
    text = pom.read()
commented = (
    "<build><plugins>\n"
    "<!-- <plugin><artifactId>maven-failsafe-plugin</artifactId></plugin> -->\n"
    "</plugins></build>"
)
with open(path, "w") as pom:
    pom.write(text.replace("</project>", commented + "\n</project>"))
PY
expect "Failsafe in a comment inside the build doesn't count" 1 "" \
  "example-plugin has ITs, but its pom doesn't declare maven-failsafe-plugin" checkout

new_tree
write_service core yes
write_plugin example
write_plugin example-extension
python3 - "${tree}/plugins/example-extension/pom.xml" <<'PY'
import sys

path = sys.argv[1]
with open(path) as pom:
    text = pom.read()
dependency = (
    "<dependencies><dependency><groupId>com.opencop.plugin</groupId>"
    "<artifactId>example</artifactId></dependency></dependencies>"
)
with open(path, "w") as pom:
    pom.write(text.replace("</project>", dependency + "\n</project>"))
PY
write_bundle example example-extension
expect "a plugin module may depend on another plugin module" 0 "example 1.0.0
example-extension 1.0.0" "" checkout

# write_core <xml inside <project>, after its dependencies>: core with the generic profile and
# extra content, for the parser's edge cases.
write_core() {
  write_service core yes
  local extra="$1"
  python3 - "${tree}/core/pom.xml" "${extra}" <<'PY'
import sys

path, extra = sys.argv[1], sys.argv[2]
with open(path) as pom:
    text = pom.read()
with open(path, "w") as pom:
    pom.write(text.replace("</project>", extra + "\n</project>"))
PY
}

new_tree
write_core '<profiles>
    <profile>
      <id>other</id>
      <dependencies>
        <dependency>
          <groupId>com.opencop.plugin</groupId>
          <artifactId>bundle</artifactId>
          <type>pom</type>
        </dependency>
      </dependencies>
    </profile>
  </profiles>'
write_plugin example-plugin
write_bundle example-plugin
expect "the bundle in another profile as well fails" 1 "" \
  "core/pom.xml takes the plugin bundle more than once" checkout

new_tree
write_core '<dependencyManagement><dependencies>
    <dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
    </dependency>
  </dependencies></dependencyManagement>'
write_plugin example-plugin
write_bundle example-plugin
expect "a plugin only in the service's dependency management passes" 0 "example-plugin 1.0.0" "" checkout

new_tree
write_core '<dependencies>
    <dependency>
      <groupId>com.example</groupId>
      <artifactId>library</artifactId>
      <exclusions>
        <exclusion>
          <groupId>com.opencop.plugin</groupId>
          <artifactId>example-plugin</artifactId>
        </exclusion>
      </exclusions>
    </dependency>
  </dependencies>'
write_plugin example-plugin
write_bundle example-plugin
expect "a plugin-group exclusion in the service passes" 0 "example-plugin 1.0.0" "" checkout

new_tree
write_core '<profiles>
    <profile>
      <id>other</id>
      <dependencies>
        <dependency>
          <groupId>com.opencop.plugin</groupId>
          <artifactId>example-plugin</artifactId>
        </dependency>
      </dependencies>
    </profile>
  </profiles>'
write_plugin example-plugin
expect "a plugin in another profile of the service fails" 1 "" \
  "core/pom.xml depends on com.opencop.plugin:example-plugin" checkout

new_tree
write_service core yes
write_service websocket no
python3 - "${tree}/websocket/pom.xml" <<'PY'
import sys

path = sys.argv[1]
with open(path) as pom:
    text = pom.read()
commented = (
    "<!-- An old plugin dependency and profile:\n"
    "<dependencies><dependency><groupId>com.opencop.plugin</groupId>"
    "<artifactId>example-plugin</artifactId></dependency></dependencies>\n"
    "<profiles><profile><id>bundle</id></profile></profiles>\n"
    "-->"
)
with open(path, "w") as pom:
    pom.write(text.replace("</project>", commented + "\n</project>"))
PY
write_plugin example-plugin
write_bundle example-plugin
expect "a commented-out plugin dependency or bundle profile in a host pom doesn't count" 0 \
  "example-plugin 1.0.0" "" checkout

# expect_bundle_entry_fails <description> <expected stderr fragment> <entry xml>: a tree with
# example-plugin and other-plugin, whose bundle lists other-plugin plainly and example-plugin as
# <entry xml>.
expect_bundle_entry_fails() {
  new_tree
  write_service core yes
  write_plugin example-plugin
  write_plugin other-plugin
  write_bundle_xml "<dependencies>
    <dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>other-plugin</artifactId>
    </dependency>
    $3
  </dependencies>"
  expect "$1" 1 "" "$2" checkout
}

expect_bundle_entry_fails "a commented-out bundle entry doesn't count" \
  "example-plugin isn't wired: list it in plugins/bundle/pom.xml" \
  "<!--
    <dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
    </dependency>
    -->"
expect_bundle_entry_fails "a test-scope bundle entry fails" \
  "plugins/bundle/pom.xml lists example-plugin at test scope, which Maven doesn't pass on to a service" \
  "<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
      <scope>test</scope>
    </dependency>"
expect_bundle_entry_fails "a provided-scope bundle entry fails" \
  "plugins/bundle/pom.xml lists example-plugin at provided scope" \
  "<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
      <scope>provided</scope>
    </dependency>"
expect_bundle_entry_fails "an optional bundle entry fails" \
  "plugins/bundle/pom.xml marks example-plugin optional, which Maven doesn't pass on to a service" \
  "<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
      <optional>true</optional>
    </dependency>"
for optional in "<optional> true </optional>" "<optional>TRUE</optional>" "<optional>
        true
      </optional>"; do
  expect_bundle_entry_fails "a bundle entry marked optional with a padded, uppercase or wrapped value fails" \
    "plugins/bundle/pom.xml marks example-plugin optional" \
    "<dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
      ${optional}
    </dependency>"
done

new_tree
write_service core yes
write_plugin example-plugin
write_bundle_xml '<dependencies>
    <dependency>
      <groupId>com.opencop.plugin</groupId>
      <artifactId>example-plugin</artifactId>
      <optional> false </optional>
    </dependency>
  </dependencies>'
expect "a bundle entry marked not optional passes" 0 "example-plugin 1.0.0" "" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle_xml '<profiles>
    <profile>
      <id>extra</id>
      <dependencies>
        <dependency>
          <groupId>com.opencop.plugin</groupId>
          <artifactId>example-plugin</artifactId>
        </dependency>
      </dependencies>
    </profile>
  </profiles>'
expect "a bundle entry inside a bundle profile fails" 1 "" \
  "plugins/bundle/pom.xml lists example-plugin in its extra profile: list each plugin only in the bundle's own dependencies" checkout

new_tree
write_service core yes
write_plugin example-plugin
write_bundle_xml '<profiles><profile><id>extra</id><dependencies><dependency><groupId>com.opencop.plugin</groupId><artifactId>example-plugin</artifactId></dependency></dependencies></profile></profiles>'
expect "a bundle entry inside a one-line bundle profile fails" 1 "" \
  "plugins/bundle/pom.xml lists example-plugin in its extra profile" checkout

new_tree
write_core '<dependencyManagement><dependencies><dependency><groupId>com.opencop.plugin</groupId><artifactId>example-plugin</artifactId></dependency></dependencies></dependencyManagement>'
write_plugin example-plugin
write_bundle example-plugin
expect "a plugin only in the service's one-line dependency management passes" 0 "example-plugin 1.0.0" "" checkout

# --- discovery ---

discover() {
  sh "${tree}/scripts/list-plugin-modules.sh" "$@"
}

new_tree
expect "discovery without a repository root prints its usage" 2 "" "usage:" discover

new_tree
write_plugin example-plugin example-plugin yes com.example
expect "a plugin module with another groupId fails discovery" 1 "" \
  "plugin module plugins/example-plugin/ has groupId 'com.example'" discover "${tree}"

new_tree
write_plugin example-plugin example-plugin yes none
expect "a plugin module that inherits its groupId fails discovery" 1 "" \
  "plugin module plugins/example-plugin/ has groupId ''" discover "${tree}"

new_tree
write_plugin example-plugin
write_module sdk sdk yes com.opencop.core.sdk
write_module host-module host-module no com.example
expect "discovery lists the modules under plugins/, skipping sdk and host modules" 0 \
  "plugins/example-plugin" "" discover "${tree}"
expect "the install order without a bundle is the plugin modules" 0 "plugins/example-plugin" "" \
  discover "${tree}" --with-bundle
write_bundle example-plugin
expect "the bundle isn't a plugin module" 0 "plugins/example-plugin" "" discover "${tree}"
expect "the install order ends with the bundle" 0 "plugins/example-plugin
plugins/bundle" "" discover "${tree}" --with-bundle
expect "discovery rejects an unknown option" 2 "" "usage:" discover "${tree}" --bundle

new_tree
write_plugin example-extension
write_plugin example
write_plugin Upper
expect "discovery prints directory names in byte order, a name before its extensions" 0 "plugins/Upper
plugins/example
plugins/example-extension" "" discover "${tree}"

new_tree
write_plugin indexless-module indexless-module no
expect "a module under plugins/ without capability indexes fails discovery" 1 "" \
  "plugins/indexless-module/ ships no capability indexes" discover "${tree}"

new_tree
write_module misplaced-plugin misplaced-plugin yes
expect "a module outside plugins/ with capability indexes fails discovery" 1 "" \
  "misplaced-plugin/ ships capability indexes, so it's a plugin module: move it to plugins/misplaced-plugin/" \
  discover "${tree}"

# --- service mode ---

new_tree
service_jar="${work_dir}/app.jar"
write_service_jar() {
  python3 - "${service_jar}" "$@" <<'PY'
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1], "w") as jar:
    for name in sys.argv[2:]:
        jar.writestr(name, b"")
PY
}
write_service core yes
write_bundle example-plugin
service() {
  sh "${tree}/scripts/check-plugin-wiring.sh" service "${tree}" core "${service_jar}"
}
non_consuming_service() {
  sh "${tree}/scripts/check-plugin-wiring.sh" service "${tree}" websocket "${service_jar}"
}

expected_plugin_member=BOOT-INF/lib/example-plugin-1.0.0.jar
write_service_jar BOOT-INF/lib/sdk-9.9.9.jar "${expected_plugin_member}"
echo "example-plugin 1.0.0" > "${tree}/bundled-plugins.txt"
expect "a service jar with the expected versioned bundle entry name passes" 0 "" "" service

echo "example-plugin 2.0.0" > "${tree}/bundled-plugins.txt"
expect "a service jar with another version of a bundled plugin fails" 1 "" \
  "core's packaged JAR lacks BOOT-INF/lib/example-plugin-2.0.0.jar" service

echo "example-plugin 1.0.0" > "${tree}/bundled-plugins.txt"
write_service_jar "fixture ${expected_plugin_member}"
expect "a space-prefixed lookalike is not the expected member" 1 "" \
  "core's packaged JAR lacks ${expected_plugin_member}" service
write_service_jar "fixture"$'\n'"${expected_plugin_member}"
expect "a newline-prefixed lookalike is not the expected member" 1 "" \
  "core's packaged JAR lacks ${expected_plugin_member}" service
write_service_jar "/${expected_plugin_member}"
expect "an absolute member name must not match after normalization" 1 "" "" service

echo "example-plugin 1.[12]" > "${tree}/bundled-plugins.txt"
write_service_jar 'BOOT-INF/lib/example-plugin-1.[12].jar'
expect "a version containing brackets matches the literal member name" 0 "" "" service
write_service_jar 'BOOT-INF/lib/example-plugin-1.1.jar'
expect "a wildcard expansion of a bracketed version must not match" 1 "" \
  "core's packaged JAR lacks BOOT-INF/lib/example-plugin-1.[12].jar" service

echo "example-plugin 1.0.0" > "${tree}/bundled-plugins.txt"
write_service_jar BOOT-INF/lib/Example-plugin-1.0.0.jar
# Check environment isolation even when the native unzip ignores inherited options.
native_unzip="$(type -P unzip)"
unzip_check_dir="${work_dir}/unzip-option-check"
unzip_checked="${work_dir}/unzip-options-checked"
mkdir -p "${unzip_check_dir}"
cat > "${unzip_check_dir}/unzip" <<'UNZIP_WRAPPER'
#!/bin/sh
if [ -n "${UNZIP:-}" ] || [ -n "${UNZIPOPT:-}" ]; then
  printf '%s\n' 'fixture unzip: expected UNZIP and UNZIPOPT to be empty' >&2
  exit 2
fi
: > "${UNZIP_FIXTURE_CHECKED}"
exec "${UNZIP_FIXTURE_NATIVE}" "$@"
UNZIP_WRAPPER
chmod +x "${unzip_check_dir}/unzip"
service_with_unzip_option_check() {
  local guard_status=0
  PATH="${unzip_check_dir}:${PATH}" UNZIP_FIXTURE_NATIVE="${native_unzip}" \
    UNZIP_FIXTURE_CHECKED="${unzip_checked}" service || guard_status=$?
  if [[ ! -f "${unzip_checked}" ]]; then
    printf '%s\n' 'fixture unzip: option check was not completed' >&2
    return 2
  fi
  return "${guard_status}"
}
UNZIP=-C UNZIPOPT=-C expect "inherited unzip options are cleared and the case-only mismatch fails" 1 "" \
  "core's packaged JAR lacks ${expected_plugin_member}" service_with_unzip_option_check

# Service mode takes the expected member list from the base manifest.
printf '%s\n' "example-plugin 1.0.0" "other-plugin 1.0.0" > "${tree}/bundled-plugins.txt"
other_plugin_member=BOOT-INF/lib/other-plugin-1.0.0.jar
write_service_jar "${expected_plugin_member}"
expect "a service jar with only the first recorded member identifies the missing second member" 1 "" \
  "core's packaged JAR lacks ${other_plugin_member}" service
write_service_jar "${other_plugin_member}"
expect "a service jar with only the second recorded member identifies the missing first member" 1 "" \
  "core's packaged JAR lacks ${expected_plugin_member}" service
write_service_jar "${expected_plugin_member}" "${other_plugin_member}"
expect "a service jar with both recorded members passes" 0 "" "" service

echo "example-plugin 1.0.0" > "${tree}/bundled-plugins.txt"
printf 'not a zip archive\n' > "${service_jar}"
expect "a service jar with invalid archive bytes cannot be listed" 1 "" \
  "cannot list ${service_jar}" service

unlistable_service() {
  sh "${tree}/scripts/check-plugin-wiring.sh" service "${tree}" core "${work_dir}/missing.jar"
}
expect "a service jar that can't be listed fails as such" 1 "" \
  "cannot list ${work_dir}/missing.jar" unlistable_service

write_service core no
expect "a consuming service without the profile fails (service)" 1 "" \
  "core/pom.xml lacks the generic bundle profile: a profile with id bundle" service

write_service websocket no
expect "a service that takes no plugins passes without the profile" 0 "" "" non_consuming_service

# --- consumers mode ---

new_tree
consumers() {
  sh "${tree}/scripts/check-plugin-wiring.sh" consumers
}
expect "consumers lists the consuming services" 0 "core" "" consumers

# --- digest mode ---

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
digest() {
  sh "${tree}/scripts/check-plugin-wiring.sh" digest "${tree}"
}
# expect_digest_change <description>: the digest differs from ${first_digest}.
expect_digest_change() {
  total=$((total + 1))
  if [[ "$(digest)" != "${first_digest}" ]]; then
    echo "PASS: $1"
  else
    echo "FAIL: $1"
    failed=$((failed + 1))
  fi
}
first_digest="$(digest)"
expect "the digest is stable for an unchanged tree" 0 "${first_digest}" "" digest
write_bundle example-plugin other-plugin
expect_digest_change "the digest changes with the bundle pom alone"
write_bundle example-plugin
first_digest="$(digest)"
write_plugin other-plugin
expect_digest_change "the digest changes with the plugin module list alone"
first_digest="$(digest)"
write_plugin other-plugin other-plugin yes com.opencop.plugin 2.0.0
expect_digest_change "the digest changes with a plugin's version alone"

new_tree
write_plugin example-plugin
mkdir -p "${tree}/no-hash-bin"
for tool in sh sed awk cut head cat sort dirname; do
  ln -s "$(command -v "${tool}")" "${tree}/no-hash-bin/${tool}"
done
digest_without_hash_tools() {
  PATH="${tree}/no-hash-bin" sh "${tree}/scripts/check-plugin-wiring.sh" digest "${tree}"
}
expect "the digest fails without a hash tool instead of printing an empty one" 1 "" \
  "cannot compute the plugin digest" digest_without_hash_tools

# --- checkout records and fresh-base mode ---

new_tree
write_service core yes
write_plugin example-plugin
write_bundle example-plugin
record_dir="${tree}/record"
mkdir -p "${record_dir}"
record() {
  sh "${tree}/scripts/check-plugin-wiring.sh" checkout "${tree}" "${record_dir}"
}
expect "checkout with a record directory still prints the bundled plugins" 0 "example-plugin 1.0.0" "" record
expect "the manifest record lists the bundled plugins" 0 "example-plugin 1.0.0" "" \
  cat "${record_dir}/bundled-plugins.txt"
expect "the digest record holds the checkout's digest" 0 \
  "$(sh "${tree}/scripts/check-plugin-wiring.sh" digest "${tree}")" "" cat "${record_dir}/plugins-digest.txt"

fresh_base() {
  sh "${tree}/scripts/check-plugin-wiring.sh" fresh-base "${record_dir}" "${tree}"
}
expect "a base that recorded the checkout's plugin set is fresh" 0 "" "" fresh_base
recorded_digest="$(cat "${record_dir}/plugins-digest.txt")"
write_plugin example-plugin example-plugin yes com.opencop.plugin 2.0.0
expect "a base that recorded another plugin set fails with both digests and the rebuild command" 1 "" \
  "the base image recorded plugin digest ${recorded_digest}, but this checkout's plugin modules, their versions and the bundle pom give $(sh "${tree}/scripts/check-plugin-wiring.sh" digest "${tree}"); rebuild it with ./docker-build.sh --build-base" \
  fresh_base
rm "${record_dir}/plugins-digest.txt"
expect "a base without a digest record fails with the rebuild command" 1 "" \
  "predates the plugin record; rebuild it with ./docker-build.sh --build-base" fresh_base

new_tree
write_service core yes
record_dir="${tree}/record"
mkdir -p "${record_dir}"
expect "a plugin-free tree records an empty manifest" 0 "" "" record
expect "the empty manifest record exists" 0 "" "" cat "${record_dir}/bundled-plugins.txt"

echo ""
echo "Results: $((total - failed))/${total} passed"
if [[ "${failed}" -gt 0 ]]; then
  exit 1
fi
