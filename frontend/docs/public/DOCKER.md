# OpenCOP Web Docker Builds

This document describes the web service image build contract. It is intended to be readable by humans and explicit enough for automation.

## Quick Start

Build the web image from the directory containing `docker-build.sh`:

```bash
./docker-build.sh
```

Or via npm (alias for the same script):

```bash
npm run build
```

Show script usage:

```bash
./docker-build.sh --help
```

## Build Contract

The Vite production bundle is built **inside** Docker. Image builds do not require:

- host Node
- host npm
- host `node_modules`
- a host Vite install

`docker-build.sh` is a thin convenience wrapper around `docker buildx build --load`. Its responsibilities are:

- apply `OPENCOP_IMAGE_TAG`;
- pass build identity into the image (`BUILD_MODE`, `BUILD_GIT_SHA`, `APP_VERSION`, `BUILD_REVISION`, `BUILD_BRANCH`, `BUILD_DATE`);
- take `APP_VERSION` when it is set (`X.Y.Z` or `X.Y.Z-<prerelease>`), and otherwise the root `package.json` version, so a development build carries `X.Y.Z-dev` and a release build `X.Y.Z`;
- warn when no valid version is found;
- apply OCI labels for revision/build date, plus version and branch labels when those values are set;
- forward `BUILD_NODE_OPTIONS` when set (Node heap workaround for the builder stage);
- forward `--clean` / `--no-cache` and `--progress=...` to `docker buildx build`;
- default `--progress=plain` when `CI` is set;
- check the built image: its `/usr/share/caddy/plugins/` must hold only the host's `index.json` and the empty `external/` mount point; that index's `hostVersion` must be the image's version; the plugins built from the same checkout (the Dockerfile's `plugins` target, copied into a test container's plugin folder) must all load with none refused; and the start-up step, run through the image's own entrypoint, must write the plugin index.

The image ships no plugins. Inside the image build, only the host app is built. It writes `plugins/index.json` into the web root: the host's version, no plugins, and a warning for the case where the start-up step did not run. Every plugin comes from the plugin folder (see [Plugins at Run Time](#plugins-at-run-time)).

It should not install host Node, run host npm, or copy local `node_modules` into the build context.

## Default Target

The default service set is:

| Module | Image |
| ------ | ----- |
| `opencop-web` | `opencop-web` |

The image is tagged as:

```text
opencop-web:${OPENCOP_IMAGE_TAG}
```

`OPENCOP_IMAGE_TAG` defaults to `0.2.0-SNAPSHOT`, the local fallback tag for the web image.

## Common Commands

Build the web image with Docker cache:

```bash
./docker-build.sh
```

Build without Docker layer cache:

```bash
./docker-build.sh --clean
```

Build with a custom image tag:

```bash
OPENCOP_IMAGE_TAG=phase4-test ./docker-build.sh
```

Stamp a release app version into the image metadata and public `index.html` comment:

```bash
APP_VERSION=0.0.0 ./docker-build.sh
```

Build for local development (uses `.env.development` instead of `.env.default`):

```bash
BUILD_MODE=development ./docker-build.sh
```

Raise the builder-stage Node heap (OOM workaround during `vite build`):

```bash
BUILD_NODE_OPTIONS=--max-old-space-size=6144 ./docker-build.sh
```

Print stable BuildKit output for debugging:

```bash
./docker-build.sh --progress=plain
```

## Raw Docker Commands

Build the web image directly with `docker buildx`:

```bash
APP_VERSION=0.0.0
BUILD_REVISION="$(git rev-parse HEAD 2>/dev/null || echo '')"
BUILD_BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '')"
BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

docker buildx build \
  -f docker/Dockerfile \
  --build-arg BUILD_MODE=default \
  --build-arg BUILD_GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)" \
  --build-arg APP_VERSION="$APP_VERSION" \
  --build-arg BUILD_REVISION="$BUILD_REVISION" \
  --build-arg BUILD_BRANCH="$BUILD_BRANCH" \
  --build-arg BUILD_DATE="$BUILD_DATE" \
  --label "org.opencontainers.image.version=$APP_VERSION" \
  --label "com.opencop.image.branch=$BUILD_BRANCH" \
  -t opencop-web:0.2.0-SNAPSHOT \
  --load \
  .
```

With the OOM workaround:

```bash
docker buildx build \
  -f docker/Dockerfile \
  --build-arg BUILD_MODE=default \
  --build-arg BUILD_GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)" \
  --build-arg BUILD_NODE_OPTIONS=--max-old-space-size=6144 \
  -t opencop-web:0.2.0-SNAPSHOT \
  --load \
  .
```

## Plugins at Run Time

The image holds no plugins. The container runs a start-up step before Caddy (`docker/plugin-index.sh`). It writes the plugin index the app loads, `/plugins/index.json`, from an optional, read-only plugin folder mounted at `/usr/share/caddy/plugins/external`, with one folder per plugin: its `package.json` and built files. It checks each plugin against the host version in the image's own `/usr/share/caddy/plugins/index.json`.

```bash
docker run -v /srv/opencop/web-plugins:/usr/share/caddy/plugins/external:ro opencop-web:${OPENCOP_IMAGE_TAG}
```

Without a plugin folder the app starts healthy but loads no plugin: everything a plugin adds (element types it draws, tools, panels) is absent, and `/admin/plugins` lists nothing. Fill the folder in one of these ways:

- **Plugin packages.** Unpack each plugin's `.tgz` (the `npm pack` output) into its own folder. npm's `package/` root becomes that folder, so it holds `package.json` and `dist/` directly. Make every file readable by all users (`chmod -R a+rX`).
- **From a checkout, with Node.** `npm run build:plugins -- --out <folder>` builds every `plugins/<name>` of the checkout into `<folder>/<name>/`, built for the checkout's version. The default folder is `dist-plugins/`; a folder inside `dist/` is refused.
- **From a checkout, with Docker only.** `docker buildx build -f docker/Dockerfile --build-arg BUILD_MODE=default --target plugins --output type=local,dest=<folder> .` writes the same folders. Pass the same `APP_VERSION` as the image so the plugins are built for its version.

An image built `FROM opencop-web` can ship plugins of its own: copy unpacked plugin folders into `/usr/share/caddy/plugins/external/`. The start-up step checks them like any other. A plugin folder mounted at that path hides them.

On a host with SELinux enforcing (Fedora, RHEL), add the `z` option to the mount (`:ro,z`) so the container may read the folder.

**An external plugin is trusted code.** It runs in every user's browser with that user's session, so it can do anything the user can do in OpenCOP. Mount only plugins you have reviewed, as the `npm pack` output their author ships, and mount the folder read-only. Every file in a plugin's folder is served to any browser that can reach the web server, except dot files and dot folders (`.npmrc`, a Kubernetes volume's `..data`). A file at the top of the plugin folder, beside the plugins' own folders (`plugin-order.json`, an archive), is never served.

Folders whose names start with `.` and `lost+found` are skipped, and symbolic links are followed. An external plugin is refused, with one log line starting `opencop-web-plugins:`, when it was built for another OpenCOP major.minor release, when a file in its folder cannot be read by every user (the web server runs as `nobody`), when its `package.json` lacks a valid `opencop.plugin.id`, an `@opencop/contributions` peer dependency naming the release, or an `exports["."]` entry file inside its own folder (a field of the wrong type counts as missing), or when an earlier folder already has its id. Folders are read in name order, so when two folders have one id, the first by name loads and the other is refused with the name of the first. A refused plugin is also listed on the app's `/admin/plugins` page with the reason. An empty or absent folder is a normal start; a folder the web server cannot read is a warning, and no external plugin loads.

A plugin loads only from an unpacked folder. An archive at the top of the plugin folder (`.tgz`, `.tar.gz`, `.tar` or `.zip`) is never unpacked or served: the start-up step logs a warning, for example `opencop-web-plugins: acme-heatmap-plugin-1.0.0.tgz is not loaded: unpack it into its own folder, then remove the archive`, and `/admin/plugins` shows the same warning. Other files at the top of the folder are ignored without a warning.

An optional `plugin-order.json` in the external folder (`{ "version": 1, "pluginOrder": ["<id>", …] }`) puts the listed plugins first, each at its first place in the list. A change applies when the container restarts.

Every plugin in the folder that is not refused loads; to leave a plugin out, remove its folder. An `enablements.json` from an earlier release does nothing; the start-up step warns when it finds one in the web root.

To see what a new image would refuse before replacing a running container:

```bash
docker run --rm -v /srv/opencop/web-plugins:/usr/share/caddy/plugins/external:ro opencop-web:<new tag> --check-only
```

It exits non-zero when it would refuse anything or cannot read the folder. An archive in the folder prints its warning but does not fail the check, since an archive left beside its unpacked folder is harmless. The index is written to `/data/opencop-web/plugins/index.json`, so `/data` must stay writable.

The start-up step is the image's `ENTRYPOINT`. Override the command (Docker's `CMD`, Kubernetes' `args`) and the step still runs first, then runs your command. Override the entrypoint (Docker's `--entrypoint`, Kubernetes' `command`) and the step does not run: the web server then serves the host's index built into the image, with no plugins and a warning on `/admin/plugins` that the start-up step did not run.

## Script Options

| Option | Behavior |
| ------ | -------- |
| `--clean`, `--no-cache` | Pass `--no-cache` to `docker buildx build`. |
| `--progress=auto\|plain\|tty\|rawjson` | Pass Docker BuildKit progress mode through to `docker buildx build`. |
| `--help`, `-h` | Print script usage. |

When `CI` is set, the script defaults to `--progress=plain` so build logs are stable text instead of compact terminal UI output. An explicit `--progress=...` option overrides that default.

## Build Args

The `docker/Dockerfile` accepts the following build args, all forwarded by `docker-build.sh`:

| Arg | Required | Default | Purpose |
| --- | -------- | ------- | ------- |
| `BUILD_MODE` | yes | `default` (script default) | Vite mode -> selects `.env.<mode>` (`default`, `development`, ...) |
| `BUILD_GIT_SHA` | no | `unknown` | Git short SHA shown in the admin footer |
| `APP_VERSION` | no | the root `package.json` version | `X.Y.Z` or `X.Y.Z-<prerelease>` app version baked into `index.html` and exposed as `import.meta.env.VITE_APP_VERSION` |
| `BUILD_REVISION` | no | unset | Full source revision for OCI metadata |
| `BUILD_BRANCH` | no | unset | Source branch for OCI metadata |
| `BUILD_DATE` | no | unset | RFC 3339 UTC image build timestamp for OCI metadata |
| `BUILD_NODE_OPTIONS` | no | `--max-old-space-size=4096` | `NODE_OPTIONS` for the builder stage |

`NODE_ENV` inside the builder is always `production`; `BUILD_MODE` only selects which `.env.<mode>` file Vite reads.

The Dockerfile sets `org.opencontainers.image.revision` and `org.opencontainers.image.created` from `BUILD_REVISION` and `BUILD_DATE`. `docker-build.sh` adds `org.opencontainers.image.version` and `com.opencop.image.branch` only when the corresponding values are non-empty, so unset builds do not get empty-string version or branch labels. The final stage runs the official Caddy binary on `debian:trixie-slim`, which sets no labels, so `docker inspect` shows only these OpenCOP labels. Docker cannot remove labels a base image sets; if a future base adds some, an OpenCOP-stamped key still overrides the inherited value. The generated `index.html` contains a public-safe `opencop-web` comment with the short build SHA and, when set, `appVersion`.

**Browser title:** The `<title>` is set via `VITE_APP_TITLE` in Vite env files. The committed `.env` provides the default (`OpenCOP`); `.env.default` overrides it for `--mode default`. To customize the title for a specific deployment without editing committed files, create a gitignored `.env.default.local` — Vite loads it automatically when `BUILD_MODE=default` (the normal build):

```dotenv
# .env.default.local  (gitignored — never commit this)
VITE_APP_TITLE=OpenCOP Demo
```

**SECURITY:** `VITE_*` values are baked into the JS bundle and shipped to the browser in plain text. Never put secrets (tokens, passwords, API keys) in `.env.*` or `.env.*.local` files.

## Troubleshooting

If Docker says `buildx` is missing, verify Buildx directly:

```bash
docker buildx version
```

If Buildx is installed in a nonstandard location, set:

```bash
DOCKER_BUILDX=/path/to/docker-buildx ./docker-build.sh
```

If the script is not executable:

```bash
chmod +x docker-build.sh
```

If a build fails and the output is too compact, rerun with plain progress:

```bash
./docker-build.sh --progress=plain
```

If `vite build` runs out of memory inside the builder stage, raise the Node heap:

```bash
BUILD_NODE_OPTIONS=--max-old-space-size=6144 ./docker-build.sh
```

## Agent Notes

For the safest local web image rebuild, run:

```bash
./docker-build.sh
```

For a build failure that needs inspection, rerun with stable text output:

```bash
./docker-build.sh --progress=plain
```

Before changing script behavior, preserve these invariants:

- no host Node dependency for Docker image builds;
- no host npm dependency for Docker image builds (other than the optional `npm run build` alias, which only invokes the script);
- `docker-build.sh` remains a wrapper around `docker buildx build --load`;
- `OPENCOP_IMAGE_TAG`, `BUILD_MODE`, `APP_VERSION`, build metadata args, `BUILD_NODE_OPTIONS`, `--clean`, `--progress=...`, and the `CI`-aware progress default remain supported.
- `VITE_APP_TITLE` is read from Vite env files (`.env`, `.env.default`, `.env.default.local`), not from a Docker build-arg. Pass overrides via a gitignored `.env.default.local` — do not add a Docker `ARG`/`ENV` path for Vite vars.
