#!/bin/sh
# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# Lists the plugin modules in a checkout, one directory per line, relative to the repository root
# (plugins/<name>). With --with-bundle, the plugin bundle follows when the checkout has one: that
# is the install order after sdk. Callers never name plugins: the base image, CI and local builds
# install and test whatever this prints.
#
# Usage: list-plugin-modules.sh <repository-root> [--with-bundle]
#
# plugin-modules-lib.sh defines a plugin module. A module under plugins/ that ships no capability
# indexes, sits in a directory other than its artifactId or declares another groupId fails here,
# and so does a module outside plugins/, other than sdk, that ships capability indexes; the wiring
# guard checks the rest. Plugins print in byte order of their directory names, the same in every
# shell, so docker-build.sh and the base image compute the same plugin digest and install order.
# Install order between plugins isn't designed yet: until it is, a plugin that depends on another
# plugin needs a directory name that sorts after it, as "example-extension" sorts after "example".
# A checkout without plugins/, like the open-source tree, prints nothing.
set -eu

case "$#:${2:-}" in
  1: | 2:--with-bundle) ;;
  *)
    echo "usage: $0 <repository-root> [--with-bundle]" >&2
    exit 2
    ;;
esac
root="$1"
with_bundle="${2:-}"
script_dir="$(cd "$(dirname "$0")" && pwd)"
. "$script_dir/plugin-modules-lib.sh"

# module_names <directory>: the names of the Maven modules directly under <directory>, sorted.
# A glob sorts whole paths, which puts "example-extension/pom.xml" before "example/pom.xml"; sort
# the names.
module_names() {
  for pom in "$1"/*/pom.xml; do
    [ -f "$pom" ] || continue
    dir="${pom%/pom.xml}"
    echo "${dir##*/}"
  done | LC_ALL=C sort
}

status=0
for name in $(module_names "$root"); do
  [ "$name" = sdk ] && continue
  if [ -d "$root/$name/$plugin_capability_index_dir" ]; then
    echo "${name}/ ships capability indexes, so it's a plugin module: move it to ${plugins_dir}/${name}/" >&2
    status=1
  fi
done

for name in $(module_names "$root/$plugins_dir"); do
  [ "$name" = "$plugin_bundle" ] && continue
  dir="$root/$plugins_dir/$name"
  pom="$dir/pom.xml"
  if [ ! -d "$dir/$plugin_capability_index_dir" ]; then
    echo "${plugins_dir}/${name}/ ships no capability indexes in ${plugin_capability_index_dir}; every module under ${plugins_dir}/ other than ${plugin_bundle}/ is a plugin module" >&2
    status=1
    continue
  fi
  artifact_id="$(project_field "$pom" artifactId)"
  if [ "$artifact_id" != "$name" ]; then
    echo "plugin module ${plugins_dir}/${name}/ has artifactId '${artifact_id}'; a plugin module's directory must match its artifactId" >&2
    status=1
    continue
  fi
  group_id="$(project_field "$pom" groupId)"
  if [ "$group_id" != "$plugin_group_id" ]; then
    echo "plugin module ${plugins_dir}/${name}/ has groupId '${group_id}'; a plugin module declares groupId ${plugin_group_id}" >&2
    status=1
    continue
  fi
  echo "$plugins_dir/$name"
done
[ "$status" -eq 0 ] || exit "$status"
if [ -n "$with_bundle" ] && [ -f "$root/$plugins_dir/$plugin_bundle/pom.xml" ]; then
  echo "$plugins_dir/$plugin_bundle"
fi
