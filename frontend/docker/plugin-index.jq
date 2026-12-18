# The plugin index rules, for the container's start-up script (docker/plugin-index.sh), which
# has no Node. Mirrors resolveIndex in scripts/plugin-build/plugin-index.ts and the package
# rules it reads with (packages/plugin-sdk/src/vite/plugin-package.ts); all are held to the
# cases in scripts/plugin-build/plugin-index.vectors.json.
#
# A field of the wrong type in a plugin's package.json reads as absent, so it refuses that
# plugin and never stops the program.
#
# Input: an array of {dir, readable, pkg} — one per folder of the external plugin directory.
# Args:  $hostVersion, $bundled (the dev server's source plugins; the container passes []),
#        $order (ids, or null), $externalUrl.
# Output: {index: {version, hostVersion, plugins}, warnings}.

def field($key): if type == "object" then .[$key] else null end;

def stringOrNull: if type == "string" then . else null end;

def majorMinor: if type == "string"
    then (capture("^[^0-9]*(?<major>[0-9]+)\\.(?<minor>[0-9]+)") // null
          | if . == null then null else "\(.major).\(.minor)" end)
    else null end;

def isPluginId: type == "string"
    and test("^[a-z0-9]+(-[a-z0-9]+)*(\\.[a-z0-9]+(-[a-z0-9]+)*)+$");

def entryOf: field("exports") as $e
    | if ($e | type) == "string" then $e
      elif ($e | type) == "object" then ($e["."] | if type == "object" then .default else . end)
      else null end
    | stringOrNull;

def leavesFolder: test("(^|/)\\.\\.(/|$)");

# The first place of each id, in order (jq's unique would sort).
def keepFirst: reduce .[] as $x ([]; if any(.[]; . == $x) then . else . + [$x] end);

def compact: with_entries(select(.value != null));

($hostVersion | majorMinor) as $host
| ($bundled | map(.id)) as $bundledIds
| (sort_by(.dir)) as $candidates
| reduce $candidates[] as $c ({accepted: [], refused: [], seen: {}};
    ($c.pkg | field("opencop") | field("plugin") | field("id")) as $id
    | ($c.pkg | field("peerDependencies") | field("@opencop/contributions")) as $built
    | ($c.pkg | entryOf) as $entry
    | (if ($c.readable | not)
         then "some files cannot be read by the web server; make every file readable by all users"
       elif $c.pkg == null then "package.json is missing or not valid JSON"
       elif ($id | isPluginId | not)
         then "package.json has no valid opencop.plugin.id (<namespace>.<name>)"
       elif $built == null
         then "package.json has no @opencop/contributions peer dependency, so its OpenCOP release is unknown"
       elif ($built | majorMinor) == null
         then "package.json's @opencop/contributions peer dependency is not an X.Y version, so its OpenCOP release is unknown"
       elif $host == null
         then "this OpenCOP's version is unknown, so no external plugin can be checked"
       elif ($built | majorMinor) != $host
         then "built for OpenCOP \($built | majorMinor) (\($built)); this OpenCOP is \($host) (\($hostVersion))"
       elif $entry == null then "package.json has no exports[\".\"] entry file"
       elif ($entry | leavesFolder)
         then "package.json's exports[\".\"] entry file is outside the plugin's folder (..)"
       elif ($bundledIds | index($id)) != null then "a bundled plugin already has the id \($id)"
       elif .seen[$id] != null then "the folder \(.seen[$id]) already has the id \($id)"
       else null end) as $reason
    | if $reason == null then
        .seen[$id] = $c.dir
        | .accepted += [{
            id: $id,
            version: ($c.pkg.version | stringOrNull),
            builtAgainst: $built,
            source: "external",
            entryUrl: "\($externalUrl)/\($c.dir)/\($entry | ltrimstr("./"))"
          } | compact]
      else
        .refused += [{
            id: (if ($id | isPluginId) then $id else $c.dir end),
            source: "external",
            dir: $c.dir,
            refused: true,
            reason: $reason
        }]
      end)
| . as $r
| ($bundled + $r.accepted) as $loadable
| ($loadable | map(.id)) as $ids
| (($order // []) | keepFirst) as $order
| ($order | map(select(. as $o | $ids | index($o)))) as $listed
| ($order | map(select(. as $o | $ids | index($o) | not))) as $unknown
| ($listed + (($ids - $listed) | sort)) as $resolved
| {
    index: {
      version: 1,
      hostVersion: $hostVersion,
      plugins: (($resolved | map(. as $id | first($loadable[] | select(.id == $id)))) + $r.refused)
    },
    warnings: (
      ($r.refused | map("\(.dir): refused: \(.reason)"))
      + ($unknown | map("plugin order names \(.), which no loadable plugin has; ignored"))
    )
  }
