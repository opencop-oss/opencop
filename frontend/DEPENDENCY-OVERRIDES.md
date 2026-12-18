# Dependency Overrides

This is the first place to look when `opencop-web` needs a package-level
dependency security fix.

Use this document for:

- `npm audit` findings that need `package.json` `overrides`.
- npm lockfile age-policy failures where an override can select an older safe
  version.
- Short-lived lockfile-policy allowlist entries when a known-safe package newer
  than 7 days must be accepted.
- `npm audit` findings with no available fix (or only a disproportionate major
  bump) that need a documented CI exception in
  `scripts/check-npm-audit-allowlist.json`.

Do not use this document for local source edits inside an installed package. For
that workflow, see [`docs/public/developer-guide/dependency-patches.md`](docs/public/developer-guide/dependency-patches.md).

## Choosing A Fix

Prefer a direct package fix before adding an exception.

1. If a direct dependency can be upgraded or downgraded cleanly, do that and
   regenerate `package-lock.json`.
2. If an upstream package pulls a vulnerable or too-new transitive dependency,
   use `package.json` `overrides` to force the needed version, then document the
   override below.
3. If the npm lockfile policy blocks a package published less than 7 days ago,
   first try an override to an older safe version. This keeps the lockfile
   policy strict for everyone.
4. If the young package is known safe and must be accepted, add a temporary
   entry to `scripts/check-npm-lock-policy.allowlist.json`. Keep the exception
   package-specific, reviewed, and short-lived. Do not lower `min-release-age`
   globally.
5. If version selection cannot fix the issue because the package contents need a
   local code change, use `patch-package` instead.
6. If no fix exists at all, or the only fix is a disproportionate major bump,
   and you've verified the vulnerable code path is not reachable (or the risk
   is otherwise acceptable), add an entry to
   `scripts/check-npm-audit-allowlist.json` so `ci:audit-critical` stops
   failing on that specific advisory ID. `npm audit` has no native per-advisory
   ignore mechanism, so this is the only way to unblock CI without masking
   other findings. Document the rationale, scope, and removal criteria here as
   well as in the allowlist file.

## Override Entry Checklist

Every active override should include:

- why the override exists;
- the dependency chain that pulls the problematic package;
- the vulnerable, too-young, or otherwise problematic version;
- the selected fixed or policy-compliant version;
- links to advisories, release notes, or review notes;
- removal criteria and a command that verifies whether removal is safe.

For a temporary lockfile-policy allowlist entry, include the same evidence in
the PR description and in the allowlist fields: `name`, `version`,
`lockfilePath`, `publishedAt`, `reason`, `approver`, `merge_request`, and
`until`.

## Lockfile Policy Script Environment

`scripts/check-npm-lock-policy.js` reads these optional environment variables.
The defaults are correct for the current public npm registry flow; do not
override them without documenting the reason in the MR.

| Variable | Default | Purpose |
|----------|---------|---------|
| `NPM_LOCK_POLICY_REGISTRY` | `https://registry.npmjs.org/` | Comma-separated list of allowed lockfile `resolved` URL prefixes. The first prefix is also used to fetch publish-time metadata. Override only for an explicitly trusted registry mirror, and keep CI, Docker, and local development consistent. |
| `NPM_LOCK_POLICY_MIN_AGE_DAYS` | `7` | Minimum package publish age, in days, for committed lockfile entries. Do not lower globally to bypass the policy; prefer a direct dependency fix, an override, or a reviewed package-specific allowlist entry. |
| `NPM_LOCK_POLICY_FETCH_CONCURRENCY` | `20` | Number of concurrent package metadata fetches. Operational tuning only; it does not change which packages pass policy. |

## Lockfile Policy and This Repository's Packages

`scripts/check-npm-lock-policy.js` checks `package-lock.json` by default.
`--lockfile <path>` (or `--lockfile=<path>`) checks another lockfile instead.
The script reads the root `workspaces` globs from the lockfile it checks, and
handles this repository's own packages this way:

- A record for a workspace folder itself (a path such as `packages/ui`, with no
  `node_modules/` segment, that matches a `workspaces` glob) is skipped when it
  has no `resolved` and no `integrity`, because it is source in this
  repository, not a download. A record at such a path that names a download is
  checked like any other package.
- A link record (`"link": true`) must point at a workspace folder. A link to
  any other folder fails.
- An installed `@opencop/*` package must be a link to a workspace folder. An
  `@opencop/*` package that would be downloaded from a registry fails, because
  the scope belongs to this repository.
- A workspace's own installed dependency (`packages/ui/node_modules/<lib>`) is
  not a workspace folder, and is checked like any other package.

`npm run test:install-checks` runs the unit tests for this script and for
`scripts/check-workspace-links.mjs`.

## npm audit Allowlist

`ci:audit-critical` runs
[`scripts/check-npm-audit-allowlist.js`](scripts/check-npm-audit-allowlist.js)
instead of calling `npm audit` directly, because plain `npm audit` has no way
to ignore a single advisory ID short of the whole severity level. The script:

1. Runs `npm audit --json` (forwarding `--audit-level`/`--omit=dev` as given).
2. For each flagged package at or above the configured severity, walks its
   `via` chain (including cascaded findings from other flagged packages) and
   checks whether every advisory in that chain has a matching `id` in
   [`scripts/check-npm-audit-allowlist.json`](scripts/check-npm-audit-allowlist.json).
3. Fails (non-zero exit) if any advisory in scope isn't fully covered. Passes,
   printing what was suppressed, otherwise.

It also warns (without failing the build) when an allowlist entry matched
nothing in the current run — a signal that entry may be stale and worth
removing — or when an entry's `revisitBy` date has passed.

Each allowlist entry requires: `id` (GHSA advisory ID), `package`, `reason`,
`reference` (advisory URL), `addedAt`, and an optional `revisitBy`. Keep this
file as small as possible — every entry is a standing exception to a security
gate — and document each entry's rationale, scope, and removal criteria in this
guide before accepting it.

## Active Lockfile-Policy Allowlist Entries

Entries in
[`scripts/check-npm-lock-policy.allowlist.json`](scripts/check-npm-lock-policy.allowlist.json)
temporarily accept a package published inside the 7-day `min-release-age`
window when no older version resolves the issue that motivated the bump. Each
entry expires on its own `until` date — after that date the package has
cleared the freshness window on its own merits and the entry becomes
redundant (safe to delete on sight).

No lockfile-policy exceptions are active. The required file remains an empty
array so the enforcement script can load it normally.

## Active Overrides


### fflate → 0.8.3

**Added:** 2026-09-03
**Reason:** Security vulnerability GHSA-px8p-9vwx-vf98 (`unzipSync` can enter an
infinite loop when parsing malformed ZIP64 archives), which `ci:audit-critical`
surfaced as high severity through `@deck.gl/geo-layers` and `@loaders.gl/3d-tiles`

#### Dependency Chain

```
@deck.gl/geo-layers
  └── @loaders.gl/3d-tiles
        └── @loaders.gl/compression
              └── fflate@0.7.4  ← vulnerable (nested copy)
```

The project already resolved `fflate@0.8.3` at the top level; only
`@loaders.gl/compression` carried its own nested `0.7.4`.

#### Why Override is Necessary

- **Vulnerable versions:** >=0.4.5 <0.4.9, >=0.5.0 <0.5.4, >=0.6.0 <0.6.11,
  >=0.7.0 <0.7.5, >=0.8.0 <0.8.3
- **Fixed versions:** 0.4.9, 0.5.4, 0.6.11, 0.7.5, 0.8.3
- **Current transitive version:** 0.7.4 (vulnerable without override)

`npm audit` reported only the `>=0.7.0 <0.7.5` range because that is where the
installed copy sat; the advisory patches five release lines. The `0.8.3` pin is
above every vulnerable range, but note that 0.8.0–0.8.2 are *also* affected — a
future bump must land on a patched version, not merely a higher one.

`npm audit fix` proposes `@deck.gl/geo-layers@9.0.6`, flagged
`isSemVerMajor: true` — a breaking downgrade of the mapping stack to remediate a
single nested transitive. The override pins the one problematic package instead
and leaves deck.gl untouched.

`@loaders.gl/compression` 4.4.1 does not import `fflate` at all — no file under
its `dist/` or `src/` references it. Its deflate and gzip classes use `pako` in
the browser and Node's `zlib` on the server. `fflate` is a declared-but-unused
dependency, so the advisory was already unreachable through this chain; the
override makes the dependency graph agree with that fact rather than relying on
an allowlist exception.

#### References

- [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98) - fflate `unzipSync` infinite loop on malformed ZIP64

#### Removal Criteria

Remove once `@loaders.gl/compression` either drops its unused `fflate`
dependency or declares a range that resolves to a patched version on its own
(either would arrive via a loaders.gl bump pulled in by deck.gl).

Check with: `npm ls fflate` — the override is unnecessary once no nested
`fflate` resolves inside a vulnerable range listed above. A version merely
higher than 0.7.5 is not sufficient: 0.8.0–0.8.2 are affected.

### @chakra-ui/cli › zod → $zod

**Added:** 2026-10-26
**Reason:** Security vulnerability GHSA-mrhx-c7xc-m3w5 (Zod can exhaust memory
while validating oversized constrained collections)

#### Dependency Chain

```
@chakra-ui/cli@3.36.1 (devDependency)
  └── zod@3.25.76  ← vulnerable (nested copy)
```

The project's own direct `zod` is already `4.6.6`; only `@chakra-ui/cli` carried
its own nested 3.x copy.

#### Why Override is Necessary

- **Vulnerable versions:** <4.6.6 — every 3.x release
- **Fixed version:** 4.6.6+
- **Current transitive version:** 3.25.76 (vulnerable without override)

There is no patched 3.x release, and `@chakra-ui/cli` (through the latest
`3.37.0`) declares `zod: ^3.25.76`, so neither a bump nor a 3.x override can fix
it. The override is **scoped** to `@chakra-ui/cli` so it cannot touch any other
consumer, and uses `$zod` — a reference to the root `zod` dependency — so the
nested copy dedupes onto the root and follows it on every future root bump,
rather than stranding the CLI on a separate pinned copy.

This crosses a zod major, so it was verified rather than assumed:

- The CLI's zod use is limited to `z.object` / `z.array` / `z.string` /
  `z.boolean` / `z.unknown` with `.optional`, `.default`, `.extend`, `.strict`,
  `.passthrough`, `.url`, `.parse`, `.safeParse` and `ZodError.issues` — all
  present in zod 4.
- The CLI runs only as `npm run chakra` (typegen), which `postinstall` invokes,
  so it executes on every `npm install` / `npm ci`, including CI and the Docker
  build. Every invocation also parses `process.env` with zod at module load
  (`dist/esm/utils/fetch.js`), so zod 4 is exercised on each run, not only by
  typegen itself.
- Typegen produced byte-identical output under zod 3.25.76 and under the
  override.

Dev-only: the CLI validates our own theme config, so the input is not
attacker-controlled.

#### References

- [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) - memory exhaustion on oversized constrained collections

#### Removal Criteria

Remove once `@chakra-ui/cli` declares a zod 4.6.6+ range (or drops zod).
Re-run the typegen and diff its output against the previous run on any
`@chakra-ui/cli` bump while the override is in place.

Check with: `npm ls zod` — the override is unnecessary once `@chakra-ui/cli`'s
declared range resolves 4.6.6+ on its own.

### @typescript-eslint/typescript-estree › minimatch → ^11.0.8

**Added:** 2026-11-05
**Updated:** 2026-12-01 (floor raised from `^11.0.1` to `^11.0.8` for
GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4 and GHSA-hqmv-qgp3-jx75)
**Reason:** Security vulnerabilities GHSA-g3hv-75wg-m249 (minimatch denial of
service through globparts amplification), moderate severity;
GHSA-cf2h-pxjq-68xw (quadratic compile time for long wildcard patterns),
GHSA-c859-jr93-m5j4 (`minimatch.escape()` output matches more or less than the
literal input) and GHSA-hqmv-qgp3-jx75 (global pattern cache retains large
expansions), high severity; all dev-only

#### Dependency Chain

```
typescript-eslint@8.46.2 (devDependency)
  └── @typescript-eslint/typescript-estree@8.46.2
        └── minimatch@9.0.9  ← vulnerable
@eslint-react/eslint-plugin@2.13.0 (devDependency)
  └── @typescript-eslint/type-utils@8.59.1
        └── @typescript-eslint/typescript-estree@8.59.1
              └── minimatch@10.2.5  ← vulnerable
@tanstack/eslint-plugin-query (devDependency)
  └── @typescript-eslint/utils
        └── @typescript-eslint/typescript-estree
              └── minimatch  ← vulnerable
```

#### Why Override is Necessary

- **Vulnerable versions:** >=7.0.0 <11.0.1 (GHSA-g3hv-75wg-m249),
  >=11.0.0 <=11.0.6 (GHSA-cf2h-pxjq-68xw), >=7.4.0 <=11.0.7
  (GHSA-c859-jr93-m5j4) and >=11.0.3 <=11.0.7 (GHSA-hqmv-qgp3-jx75)
- **Fixed version:** 11.0.8+ (published 2026-11-11)
- **Current transitive version:** 9.0.9 and 10.2.5 (vulnerable without override)

There is no backport to the 9.x or 10.x lines, and the newest
`@typescript-eslint/typescript-estree` (8.72.1) still declares
`minimatch ^10.2.2`, so no `typescript-eslint` bump fixes this. The override is
scoped to `@typescript-eslint/typescript-estree` only, so `eslint`'s own
`minimatch@3` (a different API with a default export) is untouched.

minimatch 11 replaces its matching engine (`@isaacs/nonrecursive-glob-match`)
and removes `makeRe` and `AST` from the API. `typescript-estree` uses only the
named `minimatch(path, pattern, { dot: true })` function, in
`useProgramFromProjectService.js` to match `allowDefaultProject` patterns. That
function keeps its signature in 11, and the package keeps a `require` export, so
the CommonJS caller still resolves. `eslint.config.js` does not set
`projectService` or `allowDefaultProject`, so that call is not reached by this
repo's lint run today. `npm run lint` and `npm run typecheck` pass with the
override. Re-check this entry if typed linting with `allowDefaultProject` is
turned on.

#### References

- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) - globparts amplification DoS
- [GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw) - quadratic compile time for long wildcard patterns
- [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) - `minimatch.escape()` output mismatch
- [GHSA-hqmv-qgp3-jx75](https://github.com/advisories/GHSA-hqmv-qgp3-jx75) - global pattern cache memory exhaustion

#### Removal Criteria

Remove once `@typescript-eslint/typescript-estree` declares a `minimatch` range
that resolves 11.0.8+ on its own (or drops minimatch).

Check with: `npm view @typescript-eslint/typescript-estree@latest dependencies.minimatch`
and `npm ls minimatch`

### replace-in-file › glob → ^14.0.6

**Added:** 2026-11-05
**Updated:** 2026-12-01 (floor raised from `^14.0.2` to `^14.0.6` for
GHSA-qxr8-q827-836c)
**Reason:** Security vulnerabilities GHSA-3g3m-2fjr-6pw4 (glob AbortSignal
cancellation bypass allows filesystem traversal after a timeout) and
GHSA-qxr8-q827-836c (`ignore` patterns lack the `braceExpandMax` limit applied
to `pattern`), both moderate severity, dev-only

#### Dependency Chain

```
replace-in-file@8.4.0 (devDependency)
  └── glob@13.0.6  ← vulnerable
        └── minimatch@10.2.5  ← vulnerable (GHSA-g3hv-75wg-m249)
```

#### Why Override is Necessary

- **Vulnerable versions:** >=9.0.0 <=14.0.1 (GHSA-3g3m-2fjr-6pw4) and
  >=13.0.5 <=14.0.5 (GHSA-qxr8-q827-836c)
- **Fixed version:** 14.0.6+ (published 2026-11-12)
- **Current transitive version:** 13.0.6 (vulnerable without override)

The newest `replace-in-file` (9.0.0) still declares `glob ^13.0.6`, so no bump
fixes this, and `npm audit`'s suggested `replace-in-file@7.2.0` is a downgrade.
glob 14 keeps the same exported API as 13 (the type surface differs only in
type-only imports) and moves to `minimatch ^11`, which also clears the minimatch
advisory on this chain. `replace-in-file` runs only in the `proto:*:patch`
scripts, and `npm run proto:build` passes with the override.

#### References

- [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) - AbortSignal cancellation bypass
- [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) - `ignore` patterns lack the `braceExpandMax` limit

#### Removal Criteria

Remove once `replace-in-file` declares a `glob` range that resolves 14.0.6+ on
its own.

Check with: `npm view replace-in-file@latest dependencies.glob` and `npm ls glob`

### @luma.gl/gltf › @loaders.gl/textures → 4.5.4

**Added:** 2026-11-13
**Reason:** Security vulnerability GHSA-w3rx-r6r6-pgpr (image-size infinite loop
in the ICNS parser), high severity, production dependency chain

#### Dependency Chain

```
@deck.gl/geo-layers@9.3.11   (production dependency)
  └── @luma.gl/gltf@9.3.6
        └── @loaders.gl/textures@4.4.5
              └── texture-compressor@1.0.2
                    └── image-size@0.7.5  ← vulnerable
```

#### Why Override is Necessary

- **Vulnerable versions:** image-size `>=0.6.3 <=2.0.2`
- **Fixed version:** image-size 2.0.3+, which `texture-compressor@1.0.2` cannot use
- **Current transitive version:** 0.7.5 (vulnerable without override)

`@loaders.gl/textures` 4.5.x moved `texture-compressor` from `dependencies` to an
optional peer dependency (`peerDependenciesMeta.texture-compressor.optional`), so
it is no longer installed. `@deck.gl/mesh-layers` already resolves
`@loaders.gl/textures@4.5.4`. Only `@luma.gl/gltf` still pins `@loaders.gl/*`
`~4.4.x`, in both its 9.3 and 9.4 lines (latest 9.4.2), so no luma.gl release
drops the chain. The override lifts that copy to 4.5.4 and removes
`texture-compressor` and `image-size` from the tree.

Compatibility: `@luma.gl/gltf` imports only `loadImageTexture` from
`@loaders.gl/textures`. Its `.d.ts` and `.js` are identical in 4.4.5 and 4.5.4.
The nested `@loaders.gl/gltf@4.4.5` imports `BasisLoader` and
`selectSupportedBasisFormat`, the same symbols `@loaders.gl/gltf@4.5.4` already
imports from 4.5.4 on the `@deck.gl/mesh-layers` path.

#### References

- [GHSA-w3rx-r6r6-pgpr](https://github.com/advisories/GHSA-w3rx-r6r6-pgpr) - image-size ICNS infinite loop

#### Removal Criteria

Remove once `@luma.gl/gltf` depends on `@loaders.gl/textures` 4.5 or later.

Check with: `npm view @luma.gl/gltf@latest dependencies` and `npm ls texture-compressor`

## Active npm audit Allowlist Entries

These `npm audit` findings are knowingly accepted rather than fixed. Each entry
records why the risk is acceptable and the condition that would let us drop the
exception.

### maplibre-gl — GHSA-jrc7-96c5-q579

**Added:** 2026-09-09
**Revisit by:** 2027-02-23 (re-checked 2026-11-23, when `maplibre-gl` moved to the 5.24.1 backport)

Critical XSS sanitizer bypass (CWE-79) in `maplibre-gl`'s `DOM.sanitize()`: a
live `NamedNodeMap` mutates while being iterated, so removing one attribute
shifts the collection and the next attribute is skipped, letting a crafted
event-handler attribute survive sanitization.

The fix is installed. The entry remains only because the advisory's version
range has not caught up with the 5.x backport, so `npm audit` still flags the
installed version.

#### Dependency Chain

```
opencop-web (direct production dependency)
  └── maplibre-gl@5.24.1  ← patched, still inside the advisory's <=6.4.0 range
```

#### Why Accepted Rather Than Fixed

- **5.24.1 carries the fix; the advisory does not say so.** The advisory lists
  `<=6.4.0` as vulnerable and `6.4.1` as the first patched release. The 6.4.1
  fix is maplibre-gl-js PR #8189, and the v5.24.1 release notes list the same
  PR, together with the allow-list rewrite of the sanitizer (#8532) and three
  more sanitizer fixes (#8571, #8528, #8396). Checked in the installed 5.24.1
  bundle: `DOM.sanitize` now keeps only allow-listed tags and attributes, and it
  removes attributes while iterating a `getAttributeNames()` snapshot, not the
  live `NamedNodeMap` the advisory describes. `npm audit` reads only the
  advisory's range, so it keeps flagging 5.24.1.
- **Clearing the flag needs a major bump.** Only 6.4.1 and later fall outside the
  range. Going 5.x → 6.x replaces the map engine the whole application renders
  through. That needs its own MR, its own regression pass and a perf
  comparison. It is not an audit-unblocking change.
- **The vulnerable code is also unreachable in this app** (defense in depth,
  verified against the installed 5.24.1 bundle):
  - `DOM.sanitize` has exactly one call site in the shipped code:
    `AttributionControl._updateAttributions`, which appends the sanitized nodes
    to the control's container. The other `sanitize` matches in the bundle are
    comments and `sanitizedRegExpFromScriptCodes`, an unrelated text-shaping
    helper.
  - Every map construction disables that control:
    `MapView.tsx` (`attributionControl={false}`) and
    `render-vector-tile-preview.util.ts` (`attributionControl: false`). No code
    calls `addControl(new AttributionControl(...))`.
  - Nothing in `packages/*/src` uses maplibre's `Popup` API, the other place
    user-influenced HTML would reach the DOM.
  - The map's credit line (`MapAttribution` in `MapStatusBar`) is app-owned. It
    reads source attribution strings from the map and passes them through
    `parseAttribution`, which parses into an inert `DOMParser` document and keeps
    only text and http(s) links that React renders. It never creates an
    `AttributionControl` and never assigns `innerHTML`, so showing attribution
    this way does not reach `DOM.sanitize`.

#### Removal Criteria

Drop this entry when either lands:
- the advisory lists a patched 5.x release, so `npm audit` stops flagging the
  installed version, OR
- `maplibre-gl` is upgraded to 6.4.1 or later (the 5.x → 6.x migration).

Do not move `maplibre-gl` below 5.24.1 while this entry exists. Every earlier
5.x release is truly vulnerable, and the entry would hide it.

Check with: `npm ls maplibre-gl`, `npm run ci:audit-critical`, and
`grep -rn "attributionControl" packages`

---

Check the full set with: `npm audit` and `npm run ci:audit-critical`
