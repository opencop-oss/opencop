# Build the Java Docker images for development

Use `docker-build.sh --local-core` to build development images. The builder
handles Maven caching, mirrors, and image tags and runs
`docker buildx build --load`. Maven runs inside the build containers, so image
builds do not require a host JDK, host Maven installation, local Maven
artifacts, or `~/.m2/settings.xml`.

Java image builds use [`scripts/maven-settings.xml`](../../scripts/maven-settings.xml)
for Maven dependencies and plugins. By default, Maven Central is tried first,
with Google's mirror as a fallback.

Docker and the Docker Buildx CLI plugin must be available.

## Contents

- [Build all services](#build-all-services)
- [Select build targets](#select-build-targets)
- [Tags and build identity](#tags-and-build-identity)
- [Cache and shared modules](#cache-and-shared-modules)
  - [Keeping the Maven repository in a folder](#keeping-the-maven-repository-in-a-folder)
  - [Choosing the Maven fallback mirror](#choosing-the-maven-fallback-mirror)
- [Parallel builds and logs](#parallel-builds-and-logs)
- [Troubleshooting](#troubleshooting)

## Build all services

From the repository root, run:

```bash
./docker-build.sh --local-core
```

This command rebuilds `opencop-base:latest` (see
[Cache and shared modules](#cache-and-shared-modules) for its tag) and builds
the four service images in parallel:

| Module | Image |
| --- | --- |
| `core` | `opencop-core` |
| `connect` | `opencop-connect` |
| `processor` | `opencop-processor` |
| `websocket` | `opencop-websocket` |

The default service tag is `0.2.0-SNAPSHOT`. Show the complete command help
with:

```bash
./docker-build.sh --help
```

## Select build targets

Service targets use `module:image` form.

Build only Core with the current local base image:

```bash
./docker-build.sh --local-core core:opencop-core
```

Rebuild the base image before building Core:

```bash
./docker-build.sh --local-core --build-base core:opencop-core
```

Build only the base image:

```bash
./docker-build.sh --build-base
```

Build selected services one at a time:

```bash
./docker-build.sh --local-core --sequential \
  core:opencop-core \
  processor:opencop-processor
```

## Tags and build identity

Set `OPENCOP_IMAGE_TAG` to change the tag on every requested service image:

```bash
OPENCOP_IMAGE_TAG=local-test ./docker-build.sh --local-core core:opencop-core
```

Set `APP_VERSION` to a strict `X.Y.Z` value to stamp the application version:

```bash
APP_VERSION=1.2.3 ./docker-build.sh --local-core core:opencop-core
```

When `APP_VERSION` is unset, the
[`derive-app-version.sh`](../../scripts/derive-app-version.sh)
helper accepts a `release/X.Y.Z`, `release/vX.Y.Z`, or matching dated release
branch. Other branch names leave the application version unset and produce a
warning.

The script also passes the Git SHA, full revision, detected branch, and UTC
build date to the service image.

## License material in published images

Images published by the OpenCOP team carry a `/licenses` folder: the project
`LICENSE`, the third-party notices for everything else in the image, a written
offer for the source of copyleft components, and an SPDX SBOM of the image. The team's Java image-publishing job adds these files
before pushing the image. Images you build yourself don't have it, which is
fine for running OpenCOP.

## Cache and shared modules

`opencop-base:<tag>` (default `latest`) contains the installed `opencop-parent` and `sdk`
artifacts used by service builds. Plugin modules are optional Maven modules
under `plugins/` that [`list-plugin-modules.sh`](../../scripts/list-plugin-modules.sh)
discovers. When a checkout has any, the base also holds them and the plugin
bundle that lists them. Rebuild the base after any of these change:

```bash
./docker-build.sh --local-core --build-base core:opencop-core
```

A service-only build deliberately reuses the current local base image, and the
script warns when it sees uncommitted shared-module changes. The base records
the plugin modules, versions and bundle it installed. A service build fails
before compiling, and prints the rebuild command, when its base recorded a
different set or has no record (a base built before plugin support). Running
`./docker-build.sh --local-core` without targets or additional options
rebuilds the base first. Its service builds use that base unless another build on the same Docker daemon
retags it in between. Give concurrent checkouts distinct base tags as described
below. Edits inside a plugin module don't change that record, so like `sdk`
edits they need `--build-base`.

When the base includes plugins, a consuming service's build requires a ZIP
entry named `BOOT-INF/lib/<artifactId>-<version>.jar` in its JAR for each
recorded plugin.
When the configured bundle is nonempty, `docker-build.sh` attaches the
`com.opencop.image.plugins` label to consuming service images. The label
records the bundle's plugin artifact IDs and versions.

The base image's tag comes from `OPENCOP_BASE_TAG`, which defaults to `latest`.
`--build-base` writes `opencop-base:<tag>`, and every service build starts from
that same image. Docker tags are global to the machine, so when several
checkouts build on one Docker daemon, give each its own tag. Then one
checkout's `--build-base` cannot change the shared artifacts that another
checkout's service builds use:

```bash
OPENCOP_BASE_TAG=review OPENCOP_IMAGE_TAG=review ./docker-build.sh --local-core --build-base core:opencop-core
```

Use `--clean` or `--no-cache` to bypass Docker layer cache:

```bash
./docker-build.sh --local-core --clean
```

This also gives the builds an empty BuildKit Maven repository cache, which
replaces the old one, so Maven downloads every dependency again. It does not
remove images or refresh a stale base image for a service-only build.

### Keeping the Maven repository in a folder

Docker keeps the Maven repository cache between builds on the same machine.
When the Docker daemon starts empty on every run, set `MAVEN_REPO_CACHE_DIR`
to a folder you keep instead:

```bash
MAVEN_REPO_CACHE_DIR="$PWD/.maven-repo" ./docker-build.sh --local-core
```

The script loads the folder before the builds and saves the repository back to
it when it exits, including after a failed build. Each save replaces the
folder, so use a folder only this script uses, never your own Maven repository,
and run one `docker-build.sh` at a time against it. A problem with the folder
prints a warning and never fails the build; at worst, Maven downloads every
dependency again. `--clean` does not load the folder.

### Choosing the Maven fallback mirror

Set `MAVEN_CENTRAL_FALLBACK_URL` to use a different Maven Central mirror as
the fallback. The value is built into the base image, and service images
inherit it, so rebuild the base when you change it:

```bash
MAVEN_CENTRAL_FALLBACK_URL=https://mirror.example.com/maven2 \
  ./docker-build.sh --local-core
```

To rebuild only the base image, run:

```bash
MAVEN_CENTRAL_FALLBACK_URL=https://mirror.example.com/maven2 \
  ./docker-build.sh --build-base
```

Supply the variable on every base-image build to keep using your chosen mirror.
A service-only build keeps the base you already have.

## Parallel builds and logs

Multiple service targets run in parallel by default. Set `MAX_JOBS` to a
positive integer to limit concurrent builds:

```bash
MAX_JOBS=2 ./docker-build.sh --local-core
```

Parallel runs write one log per service under a timestamped
`build-logs/<timestamp>/` directory. Before a parallel run, the script removes
directories older than the newest five.

Use `--sequential` when the machine cannot comfortably run several builders at
once.

## Troubleshooting

Verify Buildx:

```bash
docker buildx version
```

If Buildx is installed outside the locations checked by the script, set
`DOCKER_BUILDX`:

```bash
DOCKER_BUILDX=/path/to/docker-buildx ./docker-build.sh --local-core core:opencop-core
```

For stable, detailed BuildKit output, run a single target with plain progress:

```bash
./docker-build.sh --local-core --progress=plain core:opencop-core
```

For parallel builds, inspect the service log named in a `[FAIL]` message.

If a service build behaves as though shared Java changes are missing, rebuild
with `--build-base`. If Docker layer cache itself is suspect, add `--clean`.
