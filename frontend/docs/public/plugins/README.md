# Building an OpenCOP plugin in your own repository

An OpenCOP plugin adds a capability to the web app — a drawing tool, a way to draw a kind of element, a data-source section, translated strings — through the same contracts the app's own features use. This page is for a plugin built outside the OpenCOP source tree: you build it against the packages of one OpenCOP release, pack it, and place it in an install's plugin folder. No image rebuild is needed.

```mermaid
flowchart LR
  S["the release's source"] -->|"npm ci, npm run pack:packages"| T["package tarballs (opencop-*.tgz)"]
  T -->|"installed by path"| R["your plugin repository"]
  R -->|"vite build with opencopPlugin()"| D["dist/ + package.json"]
  R -->|"vitest, opencop-translations, opencop-plugin check"| C["checks"]
  D -->|"npm pack"| P["your-plugin-1.0.0.tgz"]
  P -->|"unpacked into the read-only plugin folder"| I["a running install of that release"]
```

## 1. Build the release's packages

A plugin builds against these packages of the release: `@opencop/contributions` (the plugin protocol and the contribution contracts), `@opencop/ui`, `@opencop/tools`, `@opencop/elements`, `@opencop/scene`, `@opencop/layers`, `@opencop/utils`, `@opencop/mil-std-core`, `@opencop/api` (used by the others) and `@opencop/plugin-sdk` (the test kit and the build tools). OpenCOP does not publish them: you build them from the release's source.

Run these commands in the folder that holds OpenCOP's web `package.json`.

```bash
npm ci
npm run pack:packages
```

The source must be the release you build for. Use Node.js 22.23.5 or later in 22.x, or 24.22.3 or later in 24.x, and npm 11.13 or later (that `package.json` names them in `devEngines`; an older npm or Node stops with an error that names the versions). `npm ci` installs the exact dependencies the release was tested with. `npm run pack:packages` builds the packages and writes one tarball per package to `dist/packages/tarballs/`. Every tarball, and every `@opencop/*` peer inside them, carries the version that `package.json` names, and your plugin's `package.json` names that same version. This page uses a checkout that names `0.7.0-dev`, so its tarballs are `opencop-ui-0.7.0-dev.tgz`, …; use the version your checkout names. Copy the tarballs to a folder next to your plugin repository (this page uses `../opencop-0.7.0-dev/`).

**What OpenCOP publishes.** OpenCOP's package registry holds plugin tarballs that OpenCOP builds, for its own deployments. During development everyone, OpenCOP's own developers included, builds their own package tarballs and their own plugin tarballs.

**Install them by path or URL, never by name.** The `@opencop` scope is not published on a public registry, so `"@opencop/ui": "0.7.0-dev"` would look the name up in a registry where anyone could publish it. Use `"@opencop/ui": "file:../opencop-0.7.0-dev/opencop-ui-0.7.0-dev.tgz"`.

## 2. Lay out the package

```
package.json
vite.config.ts
tsconfig.json
src/index.ts                         default export: the plugin (definePlugin)
src/locales/<language>/<namespace>.json
```

```json
{
    "name": "acme-heatmap-plugin",
    "version": "1.0.0",
    "license": "Apache-2.0",
    "type": "module",
    "exports": { ".": "./dist/index.js" },
    "files": ["dist"],
    "opencop": { "plugin": { "id": "acme.heatmap" } },
    "peerDependencies": {
        "@opencop/contributions": "0.7.0-dev",
        "@opencop/ui": "0.7.0-dev",
        "react": "<the release's version>"
    },
    "devDependencies": {
        "@opencop/contributions": "file:../opencop-0.7.0-dev/opencop-contributions-0.7.0-dev.tgz",
        "@opencop/plugin-sdk": "file:../opencop-0.7.0-dev/opencop-plugin-sdk-0.7.0-dev.tgz",
        "…": "every other @opencop tarball, by path, and every provided library at the release's version",
        "@vitejs/plugin-react": "<the release's version>",
        "happy-dom": "<the release's version>",
        "typescript": "<the release's version>"
    }
}
```

- `opencop.plugin.id` is your plugin's id, `<namespace>.<name>` in lower case (`acme.heatmap`), and must equal the id in your manifest. The install reads it before it runs any of your code.
- `peerDependencies["@opencop/contributions"]` names the release you build against, as its checkout names it. An install loads your plugin only when its own release has the same major.minor (patch releases change nothing a plugin uses).
- Which packages are peers and which you bundle, and at which versions: [dependencies.md](dependencies.md).
- The build and test tools are at the versions the release's web `package.json` names: those accept the `vite` and `vitest` the SDK names as peers. A newer one may not ([dependencies.md](dependencies.md#declaring-them-in-packagejson)).

A `tsconfig.json` that type-checks the plugin as step 5 describes (`resolveJsonModule` for the manifest's `import packageJson from "../package.json"`, `vite/client` for `import.meta.glob`, `@opencop/plugin-sdk/testing/setup` for the test matchers, and `allowImportingTsExtensions` for imports that name a `.ts` or `.tsx` file):

<!-- consumer-test: tsconfig.json -->
```json
{
    "compilerOptions": {
        "target": "ES2022",
        "lib": ["ES2022", "DOM", "DOM.Iterable"],
        "module": "ESNext",
        "moduleResolution": "Bundler",
        "jsx": "react-jsx",
        "strict": true,
        "noEmit": true,
        "allowImportingTsExtensions": true,
        "resolveJsonModule": true,
        "skipLibCheck": false,
        "types": ["vite/client", "@opencop/plugin-sdk/testing/setup"]
    },
    "include": ["src"]
}
```

An `.npmrc` that installs nothing published in the last week, and no package from a git repository, as OpenCOP's own builds do (a newly published release of a library has been, more than once, a compromised one):

<!-- consumer-test: .npmrc -->
```ini
min-release-age=7
allow-git=none
```

## 3. Write the plugin

```ts
import { definePlugin, translationsFrom } from "@opencop/contributions/plugin";
import packageJson from "../package.json";

export default definePlugin({
    manifest: { id: "acme.heatmap", name: "Heat map", version: packageJson.version },
    install(ctx) {
        for (const bundle of translationsFrom(
            import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
        ))
            ctx.registerTranslations(bundle);
        // ctx.registerTool(…), ctx.registerElementMapper(…), …
    },
});
```

`translationsFrom(import.meta.glob(…))` needs Vite (or a bundler with the same glob).

**This page is tested.** `npm run test:consumer`, run in the same checkout after `npm run pack:packages`, follows this page step by step for each plugin of the source tree, in a new folder outside any git repository (it prints where): the tarballs in `opencop-<version>/`, the plugin's folder next to them, `tsconfig.json`, `vite.config.ts` and `.npmrc` copied from the blocks on this page, and a `package.json` written by the rules in [dependencies.md](dependencies.md). Then it runs the commands below, in order. Each plugin folder it leaves is a complete plugin project you can copy and start from. An author never sets `APP_VERSION`. Only when the tarballs were packed at an `APP_VERSION` other than the committed version does the test point the `package.json`'s `@opencop/*` paths and peers at that version before it installs.

## 4. Build

<!-- consumer-test: vite.config.ts -->
```ts
// vite.config.ts
import react from "@vitejs/plugin-react";
import { opencopPlugin } from "@opencop/plugin-sdk/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react(), opencopPlugin()],
    build: { lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js" } },
    test: { environment: "happy-dom", globals: true, setupFiles: ["@opencop/plugin-sdk/testing/setup"] },
});
```

`globals: true` lets Testing Library unmount what each test rendered once the test ends. Without it, the next test still finds the last test's elements.

`opencopPlugin()` leaves every module the release provides as a bare import (the install's import map gives your plugin the app's own copy) and bundles everything else. It fails the build on an import of a module only the app may use, or of a subpath the release does not provide, naming it.

## 5. Test and check

- **Tests:** Vitest with `@opencop/plugin-sdk/testing/setup` (DOM polyfills and the jest-dom matchers), `createTestHost({ plugin })` and `validatePlugin(plugin)` from `@opencop/plugin-sdk/testing`. The test host runs the app's own plugin manager and contribution rules.
- **Chakra theme types:** OpenCOP's recipe variants (for example `<Button variant="panelText" size="panelText">`) type-check only once Chakra's types are generated from OpenCOP's theme. Add `@chakra-ui/cli` to your `devDependencies` at the release's Chakra version, and generate them from `@opencop/ui`'s theme entry after every install: `"scripts": { "postinstall": "chakra typegen node_modules/@opencop/ui/dist/theme.js" }`.
- **Types:** `skipLibCheck: false` works for the OpenCOP packages' declarations. If your plugin uses `@armyc2.c5isr.renderer/mil-sym-ts-web`, that library's own declarations do not pass a strict check, and neither do the declarations Chakra's typegen writes (`node_modules/@chakra-ui/react/dist/types/styled-system/generated/`). With this page's `tsconfig.json`, `npx tsc -p .` always reports `prop-types.gen.d.ts(16,17): error TS2304` from that folder, and exits non-zero. To fail only on errors elsewhere, run this instead. It succeeds when `tsc` passes, or when every error `tsc` reports is in one of those folders. Otherwise it prints all of `tsc`'s output and exits non-zero, also when `tsc` stops without reporting an error.

  <!-- consumer-test: typecheck -->
  ```bash
  out=$(npx tsc -p . 2>&1) || { grep -q "error TS" <<<"$out" && ! grep "error TS" <<<"$out" | grep -qvE "^node_modules/(@armyc2\.c5isr\.renderer/|@chakra-ui/react/dist/types/styled-system/generated/)"; } || { printf '%s\n' "$out"; false; }
  ```
- **Translation key types:** `npx opencop-translations --types --out src/i18n/i18next.d.ts`.
- **Translations:** `npx opencop-translations --check keys --check completeness` — every key your code uses exists, and every language has every key. "Every language" is every language OpenCOP ships: give your namespace a bundle for each, `src/locales/<language>/<namespace>.json`. The check names each bundle that is missing; `--write` adds missing keys to bundles that exist, but does not create a missing bundle. It reads OpenCOP's shared `common` strings from `node_modules`; to read another shared vocabulary (for example `mil-std`), list it in your `package.json`: `"i18nSharedNamespaces": ["mil-std"]`.
- **Dependencies:** after `vite build`, `npx opencop-plugin check` — your `package.json` names the plugin and the release, every provided package you import is a peer at the release's version, and `dist/` imports nothing the release does not provide.

## 6. Pack and deploy

`npm pack` makes `acme-heatmap-plugin-1.0.0.tgz`. Unpack it into a folder of the install's plugin folder, so the folder holds your `package.json` and `dist/`, make every file readable by all users, and restart the web container. The install never unpacks an archive: a `.tgz` left in the plugin folder does not load, and the install warns about it. `/admin/plugins` lists your plugin, or the reason it was refused. The install side: [../DOCKER.md](../DOCKER.md#plugins-at-run-time).

**Install only plugins you trust.** A plugin runs inside the OpenCOP web app with the app's full privileges, in the browser of every user who opens it, administrators included: it can call the API as that user. The install checks a plugin's package, not what its code does. Mount only `npm pack` output you have reviewed, keep the plugin folder read-only to the web container and writable only by the people who deploy, and never copy a working directory into it. The web server sends the folder's files to the browser, but not a dotfile or dot folder (`.npmrc`, `.env`, `.git/`) under `/plugins/external/`, and the install refuses a plugin whose entry (`exports["."]`) contains a `..` segment.

## Upgrading

A minor or major OpenCOP release needs your plugin rebuilt: build that release's tarballs (step 1), install them, set the `@opencop/*` paths and peers to the version its checkout names, rebuild, retest, repack. A patch release needs nothing.
