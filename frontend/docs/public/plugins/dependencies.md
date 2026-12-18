# A plugin's dependencies

Every module your plugin imports is either **provided** by OpenCOP at run time or **bundled** into your plugin when you build it. Nothing is installed when an operator deploys your plugin.

```mermaid
flowchart LR
  A["import 'react'"] -->|"left external by opencopPlugin()"| B["the install's import map"] -->|"resolves to"| C["the app's own React"]
  D["import 'date-fns'"] -->|"bundled by vite build"| E["your dist/"]
```

## The provided list

The release's provided modules are listed, exact specifier by exact specifier, in `node_modules/@opencop/plugin-sdk/dist/provided.json` — the same list the release's import map is built from. Two rules follow:

- **On the list: never bundle it, at any version.** The app gives your plugin its own instance.
- **Not on the list: bundle it.** A bare import the import map does not provide fails your plugin's load in the browser.

Subpaths count: `react/jsx-runtime` is provided; `@chakra-ui/react/stack` is not, so import `Stack` from `@chakra-ui/react`.

## Why a module is provided

- **One instance:** React, Emotion, Chakra UI, React Query, i18next and react-i18next hold state that must be the app's (hooks, the theme, the query client, the translations).
- **Shared state in OpenCOP's packages:** every `@opencop/*` entry on the list carries contexts and registries the app provides.
- **Size:** the MIL-STD rendering library (`@armyc2.c5isr.renderer/mil-sym-ts-web`) is large and shared.
- **Not yours to use:** deck.gl, luma.gl, `@opencop/api` and the app's host-only entries are neither provided nor bundleable — the app patches deck.gl, and a plugin draws through `@opencop/scene`. The build refuses them.

## Declaring them in package.json

| Kind | Where | Version |
|---|---|---|
| Provided packages you import (`@opencop/*`, React, Chakra, …) | `peerDependencies` | exactly the release's: `@opencop/*` at the version the release's checkout names, the others at the version the release's `@opencop/*` packages name as their own peers |
| The `@opencop/*` tarballs and the provided libraries, for building and testing | `devDependencies` | by tarball path for `@opencop/*`; the same exact versions for the rest |
| Libraries you bundle | `dependencies` | yours to choose |
| Build and test tools | `devDependencies` | any version that accepts the `vite` and `vitest` the release's `@opencop/plugin-sdk` names as peers; the release's own versions are known to work (below) |

Each tarball's `package.json` lists the versions it names: `tar -xzOf opencop-ui-0.7.0-dev.tgz package/package.json`. Together the tarballs name every library the release provides, at its exact version. The type packages the `@opencop/*` declarations need and that their libraries do not ship (`@types/react`, `@types/react-dom`, `@types/luxon`) are not peers: a strict type check (`skipLibCheck: false`) needs them in `devDependencies`, at the version the release's web `package.json` names, or the version its range starts from where it names a range (`^19.2.14` → `19.2.14`). Add the `@types` package of any other library your own code imports the same way, unless an `@opencop/*` package already names it as a peer (`@types/geojson`, for `import type { Feature } from "geojson"`): you pin that one with the other peers, below.

The build and test tools must accept the `vite` and `vitest` that `@opencop/plugin-sdk` names as peers. A tool's newest release may not: a newer `@vitejs/plugin-react` can need a newer major `vite`, and `npm install` then fails with `ERESOLVE`. The versions the release's web `package.json` names for `@vitejs/plugin-react`, `typescript` and `happy-dom` are the set the release builds and tests its own plugins with, and are known to work.

Pin every provided library in `devDependencies` too, even one you do not import: npm otherwise resolves a provided package's own peers (for example `react-dom`) to their newest release, which can need a newer React than the release provides.

The `@opencop/*` packages name the libraries the release provides at an exact version, and any other library they need at a caret range. Pin those caret-range libraries in `devDependencies` too, at the version the range starts from. A newer release that npm picks on its own can bring type declarations that fail your type check, in files that are not yours.

The `@opencop/*` packages name each other as optional peers, so npm never installs one for you. Add every tarball that `npm run pack:packages` writes to `devDependencies`, not only the ones your plugin imports: each `@opencop/*` package names the others it uses as peers, and `npm install` fails with `ERESOLVE` when one of them is missing.

## Choosing a library to bundle

Prefer small, stateless libraries. Never bundle a second copy of anything that renders with or reads OpenCOP's React tree. What you bundle ships in your tarball, under its license, and its size adds up across plugins.

## Upgrading to a new release

Your plugin loads only on the major.minor it was built for. For a new minor or major release: build its tarballs from its source ([README.md](README.md#1-build-the-releases-packages)), install them, set every `@opencop/*` path and peer to the version its checkout names and every provided peer to the versions its tarballs name, rebuild, retest and repack. A patch release needs nothing.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| The browser reports `Failed to resolve module specifier "x"`, or `/admin/plugins` says your plugin imports `x`, which the release does not provide | `x` was left external but is not provided | Bundle it: use `opencopPlugin()`, which externalizes only the provided list |
| `Invalid hook call`, or a context that is missing | You bundled a second React or Chakra | Leave it external (`opencopPlugin()` does) |
| npm `ERESOLVE` | A peer is not at the release's version, an `@opencop/*` tarball is missing, or a tool needs another `vite` or `vitest` | Use the versions the release's `@opencop/*` packages name, add every tarball, and use the release's own tool versions |
| `/admin/plugins` says your plugin was built for another release | Its `@opencop/contributions` peer has another major.minor | Rebuild against this release |
| A test fails to import an `@opencop/*` package in Node | An old SDK test setup | Use `@opencop/plugin-sdk/testing/setup` from the same release |

## Offline builds

You build the `@opencop/*` tarballs from the release's source, but that build (`npm ci`) and the libraries the tarballs name as peers come from an npm registry. An author without network access needs a registry mirror or a pre-filled npm cache.

## Checking your plugin

Add `opencopPlugin()` to your build, and run `npx opencop-plugin check` in your CI after the build: it fails on each rule above and says how to fix it.
