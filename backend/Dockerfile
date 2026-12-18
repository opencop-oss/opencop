# Copyright 2026 NexTech Solutions LLC
# SPDX-License-Identifier: Apache-2.0

ARG OPENCOP_BASE_IMAGE=opencop-base:latest
ARG MODULE_DIR=core
ARG SYSTEM_LICENSE_EDITION=restricted
# CI sets these to add /licenses (see the last stages). Other builds keep the
# defaults and get an image without /licenses, which must not be pushed.
ARG COMPLIANCE_TOOLS_IMAGE=scratch
ARG FINAL_STAGE=service

# Stage 0: check the base against the checkout. The base records the plugin set it installed;
# this stage computes the checkout's from the build context, on the base this build uses, and
# fails with the rebuild command when they differ. Any context change reruns it, but its one
# output file never changes, so the builder's cached layers stay valid.
FROM ${OPENCOP_BASE_IMAGE} AS base-plugin-check
RUN --mount=type=bind,target=/context --network=none \
    sh /context/scripts/check-plugin-wiring.sh fresh-base /build /context \
 && echo checked > /base-plugin-check

# Stage 1: Build the service
FROM ${OPENCOP_BASE_IMAGE} AS source-common

ARG MODULE_DIR
# Build beside the base image's modules, so the service's bundle profile finds
# /build/plugins/bundle/pom.xml when the base installed a plugin bundle.
WORKDIR /build/${MODULE_DIR}

# Depending on the check makes a base from another plugin set fail before any Maven step.
COPY --from=base-plugin-check /base-plugin-check /build/.base-plugin-check

ARG BYTEDECO_CLASSIFIER
ARG SYSTEM_LICENSE_EDITION

RUN if [ "$MODULE_DIR" = core ]; then \
      case "$SYSTEM_LICENSE_EDITION" in \
        restricted|development) ;; \
        *) echo "Core requires the restricted or development build edition." >&2; exit 1 ;; \
      esac; \
    fi

ENV MAVEN_CACHE_REPO=/root/.m2-cache/repository \
    MAVEN_IMAGE_REPO=/root/.m2/repository

# Copy build tooling and pom first so dependency resolution is cached
# independently of source changes
COPY ${MODULE_DIR}/pom.xml ./pom.xml
COPY ${MODULE_DIR}/.mvn .mvn
COPY ${MODULE_DIR}/mvnw mvnw
RUN chmod +x mvnw

RUN --mount=type=cache,id=opencop-maven-repository,target=/root/.m2-cache/repository,sharing=locked \
    rm -rf "$MAVEN_CACHE_REPO/com/opencop" \
 && mkdir -p "$MAVEN_CACHE_REPO/com" \
 && cp -a "$MAVEN_IMAGE_REPO/com/opencop" "$MAVEN_CACHE_REPO/com/" \
 && ./mvnw -Dmaven.repo.local="$MAVEN_CACHE_REPO" ${BYTEDECO_CLASSIFIER:+-Dbytedeco.classifier=${BYTEDECO_CLASSIFIER}} dependency:go-offline

# Now copy source — only this layer and below rebuild on code changes
COPY ${MODULE_DIR}/src ./src
# The wiring guard checks the packaged jar. Copied after the dependency layers, so a guard edit
# keeps them.
COPY scripts/check-plugin-wiring.sh scripts/plugin-modules-lib.sh /build/

# A Core image receives its descriptor during this build.
FROM source-common AS source-development
RUN if [ "$MODULE_DIR" = core ] && [ -d src/nts-licensing ]; then cp src/nts-licensing/dev-resources/system-license.properties src/main/resources/; fi

FROM source-common AS source-restricted
ARG SYSTEM_LICENSE_ID
ARG SYSTEM_LICENSE_PUBLIC_KEY
RUN if [ "$MODULE_DIR" = core ]; then \
      if [ ! -s src/nts-licensing/issuer-public.pem ] || [ ! -f src/nts-licensing/tools/WriteRestrictedLicense.java ]; then \
        echo "Restricted Core requires the private sources and the versioned issuer public key." >&2; exit 1; \
      fi; \
      java -Djava.properties.date="OpenCOP system license" src/nts-licensing/tools/WriteRestrictedLicense.java; \
    fi

FROM source-${SYSTEM_LICENSE_EDITION} AS builder

RUN --mount=type=cache,id=opencop-maven-repository,target=/root/.m2-cache/repository,sharing=locked \
    rm -rf "$MAVEN_CACHE_REPO/com/opencop" \
 && mkdir -p "$MAVEN_CACHE_REPO/com" \
 && cp -a "$MAVEN_IMAGE_REPO/com/opencop" "$MAVEN_CACHE_REPO/com/" \
 && ./mvnw -Dmaven.repo.local="$MAVEN_CACHE_REPO" ${BYTEDECO_CLASSIFIER:+-Dbytedeco.classifier=${BYTEDECO_CLASSIFIER}} package -Dskip.unit.tests=true -Dskip.component.tests=true \
 && set -- $(find target -maxdepth 1 -type f -name '*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar') \
 && [ "$#" -eq 1 ] \
 && cp "$1" /build/app.jar \
 && sh /build/check-plugin-wiring.sh service /build "${MODULE_DIR}" /build/app.jar


# Stage 2: Runtime image. Debian packages ship their copyright files, which
# slim images keep, so the OS layer carries its own license notices.
FROM debian:trixie-slim@sha256:a72b4433de1cf7d6bae0c4cee74d0547f58601a643b3375f070c51600d63b6b2 AS image-common

# Extra Debian packages one service needs, such as Connect's VA-API libraries.
ARG RUNTIME_EXTRA_PACKAGES=""

ENV JAVA_HOME=/opt/jre/jre-25
ENV PATH="${JAVA_HOME}/bin:${PATH}"
# Without a UTF-8 locale, Java encodes file names as ASCII on glibc.
ENV LANG=C.UTF-8

# wget runs the compose health checks.
RUN apt-get update \
 && apt-get install -y --no-install-recommends wget ${RUNTIME_EXTRA_PACKAGES} \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/jre/jre-25 $JAVA_HOME
# A service-only build reuses the local opencop-base. One built before the move
# to Debian carries an Alpine JRE that cannot run here; fail the build, not the
# container. -XX:-UsePerfData keeps the JVM from leaving files in /tmp.
RUN "$JAVA_HOME/bin/java" -XX:-UsePerfData -version \
 || { echo "ERROR: the JRE from opencop-base does not run on this image; rebuild the base with ./docker-build.sh --build-base" >&2; exit 1; }

# The services read settings such as opencop.db.url from environment variables whose names are not
# shell identifiers. Bash forwards them; -p skips inherited Bash startup settings and keeps the
# configured service identity.
ENTRYPOINT ["/bin/bash", "-p", "/usr/local/bin/opencop-entrypoint"]

ARG APPLICATION_USER=spring
RUN groupadd --system "$APPLICATION_USER" \
 && useradd --system --gid "$APPLICATION_USER" --create-home --shell /usr/sbin/nologin "$APPLICATION_USER"

RUN mkdir /app && chown -R "$APPLICATION_USER" /app
WORKDIR /app

ARG JAVA_NATIVE_ACCESS_OPTIONS=""
ENV APPLICATIONINSIGHTS_AGENT_JAR=/app/applicationinsights-agent.jar \
    JAVA_TOOL_OPTIONS="-javaagent:/app/applicationinsights-agent.jar -Dotel.instrumentation.micrometer.enabled=true -Dotel.instrumentation.micrometer.prometheus-mode.enabled=true" \
    JDK_JAVA_OPTIONS="${JAVA_NATIVE_ACCESS_OPTIONS}"

COPY --from=builder \
  --chown=${APPLICATION_USER}:${APPLICATION_USER} \
  --chmod=0444 \
  /opt/applicationinsights-agent.jar /app/applicationinsights-agent.jar

ARG BUILD_GIT_SHA=unknown
ARG APP_VERSION=
ARG BUILD_REVISION=
ARG BUILD_BRANCH=
ARG BUILD_DATE=
ENV BUILD_GIT_SHA=${BUILD_GIT_SHA} APP_VERSION=${APP_VERSION} BUILD_REVISION=${BUILD_REVISION} BUILD_BRANCH=${BUILD_BRANCH} BUILD_DATE=${BUILD_DATE}
LABEL org.opencontainers.image.revision=${BUILD_REVISION} org.opencontainers.image.created=${BUILD_DATE}

COPY --from=builder \
  --chown=${APPLICATION_USER}:${APPLICATION_USER} \
  --chmod=0444 \
  /build/app.jar /app/app.jar

# Runs `java -jar /app/app.jar` unless OPENCOP_PLUGIN_DIR selects the mounted plugin directory.
# The application user cannot modify this root-owned entrypoint.
# The runtime stage above sets the ENTRYPOINT that runs it with a shell that keeps the environment.
COPY --chmod=0555 scripts/service-entrypoint.sh /usr/local/bin/opencop-entrypoint

# Use the launcher's fixed path so PropertiesLauncher starts with an empty, image-owned home.
RUN loader_home="$(sed -n 's/^loader_home=//p' /usr/local/bin/opencop-entrypoint)" \
 && mkdir -p "$loader_home" \
 && chmod 0555 "$loader_home"

EXPOSE 8080
USER $APPLICATION_USER
RUN version=$(/usr/bin/timeout --version); status=$?; \
    case "$status:$version" in \
      '0:timeout (GNU coreutils)'*) ;; \
      *) printf 'Expected GNU coreutils at /usr/bin/timeout, exit %s, got: %s\n' "$status" "${version:-<no output>}" | head -n 1 >&2; exit 1 ;; \
    esac
RUN loader_home="$(sed -n 's/^loader_home=//p' /usr/local/bin/opencop-entrypoint)" \
 && test -d "$loader_home" \
 && test ! -L "$loader_home" \
 && test "$(stat -c '%u:%g:%a' "$loader_home")" = 0:0:555 \
 && test ! -w "$loader_home" \
 && contents="$(find "$loader_home" -mindepth 1 -maxdepth 1 -print)" \
 && test -z "$contents"

FROM image-common AS image-development
LABEL com.opencop.license-edition="standard"

FROM image-common AS image-restricted
ARG SYSTEM_LICENSE_ID
ARG SYSTEM_LICENSE_PUBLIC_KEY
LABEL com.opencop.license-edition="restricted" \
      com.opencop.license-id="${SYSTEM_LICENSE_ID}" \
      com.opencop.license-issuer-key="${SYSTEM_LICENSE_PUBLIC_KEY}"

FROM image-${SYSTEM_LICENSE_EDITION} AS service-core
FROM image-common AS service-connect
FROM image-common AS service-processor
FROM image-common AS service-websocket
FROM service-${MODULE_DIR} AS service

# The license audit's notice report. CI replaces this empty stage with the
# folder holding third-party-notices.txt (--build-context third-party-notices=).
FROM scratch AS third-party-notices

# Stage 3 (CI only): a compliance toolkit image lays out /licenses from the
# finished service image's filesystem: the LICENSE, a source offer, an SBOM and
# the third-party notices for what this image contains. OpenCOP's own artifacts
# (Maven group com.opencop) are covered by the LICENSE. Internal images, from
# main or a release line's schedule, are built without the license audit's
# notices (docker-build.sh SKIP_AUDIT_NOTICES), so their notices hold only what
# the image's own files carry.
#
# Connect also lists the native FFmpeg build inside its bytedeco jar, which a
# filesystem scan cannot see, from the inventory that only describes the
# linux-x86_64 jar (see ci/license-audit/license-audit.md).
FROM ${COMPLIANCE_TOOLS_IMAGE} AS compliance
ARG IMAGE_NAME
ARG APP_VERSION=
ARG MODULE_DIR
COPY LICENSE /project/LICENSE
COPY ci/license-audit/external-components/connect-ffmpeg-natives.spdx.yml /project/connect-ffmpeg-natives.spdx.yml
RUN --mount=type=bind,from=service,target=/rootfs \
    --mount=type=bind,from=third-party-notices,target=/notices \
    set -eu; \
    set --; \
    if [ -s /notices/third-party-notices.txt ]; then \
      set -- --notices /notices/third-party-notices.txt; \
    fi; \
    if [ "$MODULE_DIR" = connect ]; then \
      listing="$(python3 -m zipfile -l /rootfs/app/app.jar)"; \
      natives="$(printf '%s\n' "$listing" \
        | sed -n -E 's#^(BOOT-INF/lib/ffmpeg-[^ ]+-(android|ios|linux|macosx|windows)-[a-z0-9_-]+\.jar) .*#\1#p')"; \
      case "$natives" in \
        BOOT-INF/lib/ffmpeg-*-linux-x86_64.jar) [ "$(printf '%s\n' "$natives" | wc -l)" -eq 1 ] ;; \
        *) false ;; \
      esac || { \
        echo "connect ships ${natives:-no FFmpeg native jar}; connect-ffmpeg-natives.spdx.yml describes only the linux-x86_64 build, so a licensed image of another one, such as linux-arm64 or a -gpl build, needs an inventory of its own first" >&2; \
        exit 1; \
      }; \
      set -- "$@" --sbom-supplement /project/connect-ffmpeg-natives.spdx.yml; \
    fi; \
    ci-compliance licenses \
      --rootfs /rootfs \
      --image "$IMAGE_NAME" \
      --version "$APP_VERSION" \
      --project-license /project/LICENSE \
      --first-party-group com.opencop \
      --output /licenses \
      "$@"

FROM service AS service-licensed
COPY --from=compliance /licenses /licenses

FROM ${FINAL_STAGE}
