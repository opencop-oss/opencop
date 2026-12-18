# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

# OpenCOP Web - Multi-stage build for serving static files with Caddy
#
# BUILD MODES (required):
#   BUILD_MODE determines which .env.[mode] file Vite uses.
#   Environment variables are baked into the JS bundle at build time.
#   NODE_ENV is always 'production' (optimized build) regardless of mode.
#
#   default      -> .env.default      (relative URLs)
#   development  -> .env.development  (localhost URLs)
#
# USAGE:
#   # Default-mode image
#   TAG=0.2.0-SNAPSHOT
#   docker build \
#     --build-arg BUILD_MODE=default \
#     --build-arg BUILD_GIT_SHA=$(git rev-parse --short HEAD) \
#     --build-arg BUILD_REVISION=$(git rev-parse HEAD) \
#     --build-arg BUILD_BRANCH=$(git rev-parse --abbrev-ref HEAD) \
#     --build-arg BUILD_DATE=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
#     -t opencop-web:$TAG -f docker/Dockerfile .
#
#   # Development-mode image
#   docker build \
#     --build-arg BUILD_MODE=development \
#     --build-arg BUILD_GIT_SHA=$(git rev-parse --short HEAD) \
#     -t opencop-web:dev -f docker/Dockerfile .
#
#   # Optional: raise Node heap for the builder if a host needs more headroom
#   docker build \
#     --build-arg BUILD_MODE=default \
#     --build-arg BUILD_GIT_SHA=$(git rev-parse --short HEAD) \
#     --build-arg BUILD_NODE_OPTIONS=--max-old-space-size=6144 \
#     -t opencop-web:$TAG -f docker/Dockerfile .
#
# CI sets these to add /licenses (see the last stages). Other builds keep the
# defaults and get an image without /licenses, which must not be pushed.
ARG COMPLIANCE_TOOLS_IMAGE=scratch
ARG FINAL_STAGE=runtime


######################################################################################
## Workspace manifests
## Every workspace package.json at its own path, and nothing else of the source. npm ci
## skips a workspace folder that has no package.json and drops its link without an error,
## so all of them must be in place before the install. Copying only the manifests keeps the
## install layer cached when source alone changes.
######################################################################################

FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS manifests

WORKDIR /src

COPY packages packages
COPY plugins plugins
RUN find packages plugins -mindepth 2 -maxdepth 2 ! -name package.json -exec rm -rf {} +

######################################################################################
## Dependencies
## The installed workspace and its source, shared by the host build and the plugin build.
## Its node_modules never reach the final image.
######################################################################################

# The pinned Node release bundles an npm version satisfying the package engine
# requirement without a runtime self-upgrade.
FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS deps

WORKDIR /app

COPY package*.json ./
COPY .npmrc ./
COPY patches ./patches
COPY --from=manifests /src/packages packages
COPY --from=manifests /src/plugins plugins
# npm ci's postinstall runs Chakra typegen on theme/theme.ts with only this folder present, so
# theme/ must not import other folders or workspace packages (enforced by eslint.config.js).
COPY packages/ui/src/theme packages/ui/src/theme
COPY scripts/check-npm-lock-policy.js scripts/check-npm-lock-policy.js
COPY scripts/check-npm-lock-policy.allowlist.json scripts/check-npm-lock-policy.allowlist.json
COPY scripts/check-workspace-links.mjs scripts/check-workspace-links.mjs

RUN node scripts/check-npm-lock-policy.js
RUN npm ci
RUN node scripts/check-workspace-links.mjs

COPY . .

ARG BUILD_MODE
ARG BUILD_GIT_SHA=unknown
ARG APP_VERSION=
ARG BUILD_NODE_OPTIONS=--max-old-space-size=4096
ENV BUILD_GIT_SHA=${BUILD_GIT_SHA}
ENV APP_VERSION=${APP_VERSION}
ENV NODE_OPTIONS=${BUILD_NODE_OPTIONS}

# Every workspace takes the version the image reports. A release line keeps
# main's X.Y.0-dev in its package.json files, and a plugin built from this stage
# reads its version from its own package.json, so without this the plugins built
# for a 0.7.3 image would say 0.7.0-dev. Only the package.json files change; the
# install above is done and the lockfile is not read again.
RUN if [ -n "$APP_VERSION" ]; then \
      npm pkg set "version=$APP_VERSION" --workspaces --include-workspace-root; \
    fi

######################################################################################
## Plugins (never part of the web image)
## Installable plugin folders, one per plugins/<dir>, built for this image's version:
##   docker buildx build -f docker/Dockerfile --build-arg BUILD_MODE=default \
##     --target plugins --output type=local,dest=<folder> .
## writes them to <folder>, ready to mount as the web plugin folder.
######################################################################################

FROM deps AS plugins-build
# An ARG does not reach a child stage; each stage that reads it declares it again.
ARG BUILD_MODE
RUN node scripts/plugin-build/build-plugins.ts --mode ${BUILD_MODE} --out /plugins-out \
 && chmod -R a+rX /plugins-out

FROM scratch AS plugins
COPY --from=plugins-build /plugins-out /

######################################################################################
## Builder
## The host app only, to /app/dist: the image ships no plugins.
######################################################################################

FROM deps AS build
ARG BUILD_MODE

# Vite will read .env and .env.[BUILD_MODE].
RUN npm exec vite -- build --mode ${BUILD_MODE}

# Vite copies public/ into dist/ keeping each file's mode from the build context,
# so a checkout made under a restrictive umask (e.g. 077) yields 0600 files that
# Caddy, running as `nobody`, answers with 403 — the host's plugin index among them.
RUN chmod -R a+rX dist

############################################################
## File Server - the official Caddy binary and the built files
############################################################

# The official Caddy build. Only its static binary ships.
FROM caddy:2.11-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS caddy

# Debian packages ship their copyright files, which slim images keep, so the
# OS layer carries its own license notices.
FROM debian:trixie-slim@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2 AS runtime

# wget runs the compose health check. media-types provides the /etc/mime.types
# the official image ships, which Caddy uses for Content-Type headers. jq is what
# the start-up step (plugin-index.sh) reads plugin package.json files with: the web
# image has no Node. Its version is the Debian release's.
RUN apt-get update \
 && apt-get install -y --no-install-recommends jq media-types wget \
 && rm -rf /var/lib/apt/lists/*

COPY --from=caddy /usr/bin/caddy /usr/bin/caddy

# Caddy keeps its data and config here, as in the official image.
ENV XDG_CONFIG_HOME=/config \
    XDG_DATA_HOME=/data

COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY docker/plugin-index.sh /usr/local/bin/opencop-plugin-index
COPY docker/plugin-index.jq /usr/local/share/opencop/plugin-index.jq

# Create data/config dirs with proper permissions for non-root user
# (Caddy's TLS subsystem initializes even when auto_https is off). The plugin
# index is written under /data at start; an operator's plugin folder is mounted,
# read-only, at /usr/share/caddy/plugins/external, the only place plugins load from.
RUN mkdir -p /data/caddy /data/opencop-web/plugins /config/caddy /usr/share/caddy/plugins/external && \
    chown -R nobody:nogroup /data /config && \
    chmod 0755 /usr/local/bin/opencop-plugin-index && \
    chmod 0644 /usr/local/share/opencop/plugin-index.jq

COPY --from=build /app/dist /usr/share/caddy/

ARG APP_VERSION=
ARG BUILD_REVISION=
ARG BUILD_BRANCH=
ARG BUILD_DATE=
LABEL org.opencontainers.image.revision=${BUILD_REVISION} org.opencontainers.image.created=${BUILD_DATE}

USER nobody

# Port exposed for deployments with optional upstream TLS termination.
EXPOSE 80

# Writes /plugins/index.json, then runs the command: an image that sets its own CMD keeps
# the plugin index.
ENTRYPOINT ["/usr/local/bin/opencop-plugin-index"]
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]

############################################################
## Licenses (CI only)
############################################################

# The license audit's notices job output: third-party-notices.txt and the SBOM
# supplement of the bundled npm packages. CI replaces this empty stage with that
# folder (--build-context third-party-notices=).
FROM scratch AS third-party-notices

# A compliance toolkit image lays out /licenses from the finished runtime
# filesystem: the LICENSE, a source offer, an SBOM that also lists the npm
# packages inside the bundle, and the third-party notices. Internal images, from
# main or a release line's schedule, are built without the notices folder
# (docker-build.sh SKIP_AUDIT_NOTICES): their SBOM leaves out the bundled
# packages and their notices hold only what the image's own files carry.
FROM ${COMPLIANCE_TOOLS_IMAGE} AS compliance
ARG APP_VERSION=
COPY LICENSE /project/LICENSE
RUN --mount=type=bind,from=runtime,target=/rootfs \
    --mount=type=bind,from=third-party-notices,target=/notices \
    set -eu; \
    set --; \
    if [ -s /notices/third-party-notices.txt ]; then \
      set -- --notices /notices/third-party-notices.txt \
        --sbom-supplement /notices/bundle-packages.spdx.json; \
    fi; \
    ci-compliance licenses \
      --rootfs /rootfs \
      --image opencop-web \
      --version "$APP_VERSION" \
      --project-license /project/LICENSE \
      --output /licenses \
      "$@"

FROM runtime AS runtime-licensed
COPY --from=compliance /licenses /licenses

FROM ${FINAL_STAGE}
