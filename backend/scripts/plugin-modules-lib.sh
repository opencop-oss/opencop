# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# The plugin-module convention for the build scripts. list-plugin-modules.sh and
# check-plugin-wiring.sh source this file; it does nothing on its own. The license audit's
# source_policy.py mirrors its names for fast-source, and a test there ties the two copies.
#
# A plugin module is a Maven module directly under $plugins_dir/, other than the bundle, that:
#   - lives in a directory named after its artifactId;
#   - declares groupId com.opencop.plugin and a literal <version>, which equals sdk.version;
#   - ships capability indexes in $plugin_capability_index_dir.
# No other module ships capability indexes, except sdk. Services declare bundled plugin
# dependencies through $plugins_dir/$plugin_bundle/pom.xml. In these scripts, a bundled plugin
# is one the bundle lists.

plugin_group_id=com.opencop.plugin
# The directory that holds every plugin module and the bundle, one level down.
plugins_dir=plugins
# The bundle's directory under $plugins_dir and its artifactId, and the id of the profile that
# pulls it into a service.
plugin_bundle=bundle
# IntegrationCapabilityIndexReader reads META-INF/opencop/integration-capabilities/v1 from the
# classpath.
plugin_capability_index_dir=src/main/resources/META-INF/opencop/integration-capabilities/v1

# strip_xml_comments <file>: the file without its XML comments, keeping one output line per input
# line. Every pom reader reads through it, so a commented-out element never counts.
strip_xml_comments() {
  awk '
    {
      rest = $0
      out = ""
      while (rest != "") {
        if (in_comment) {
          end = index(rest, "-->")
          if (!end) break
          rest = substr(rest, end + 3)
          in_comment = 0
        } else {
          start = index(rest, "<!--")
          if (!start) {
            out = out rest
            break
          }
          out = out substr(rest, 1, start - 1)
          rest = substr(rest, start + 4)
          in_comment = 1
        }
      }
      print out
    }
  ' "$1"
}

# project_field <pom> <field>: the project's own <field> (groupId, artifactId, version). Skips the
# <parent> block and stops at the first section that can name other artifacts, so an inherited
# field reads as empty.
project_field() {
  strip_xml_comments "$1" | awk -v field="$2" '
    /<parent>/ { in_parent = 1 }
    in_parent { if (/<\/parent>/) in_parent = 0; next }
    /<(properties|dependencyManagement|dependencies|build|profiles|modules)>/ { exit }
    index($0, "<" field ">") {
      value = $0
      sub(".*<" field ">", "", value)
      sub("</" field ">.*", "", value)
      print value
      exit
    }
  '
}
