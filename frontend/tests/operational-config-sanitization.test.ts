// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ConfigEnv, UserConfig } from "vite";
import viteConfig from "../vite.config";

function uncommentedLines(source: string): string[] {
    return source.split(/\r?\n/).filter((line) => line.trim() && !line.trimStart().startsWith("#"));
}

function withProxyEnvironment<T>(values: Record<string, string>, callback: () => T): T {
    const keys = [
        "VITE_DEV_PROXY_TARGET",
        "VITE_DEV_PROXY_TARGET_CORE",
        "VITE_DEV_PROXY_TARGET_WS",
    ];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    Object.assign(process.env, values);
    try {
        return callback();
    } finally {
        for (const key of keys) {
            const priorValue = previous[key];
            if (priorValue === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = priorValue;
            }
        }
    }
}

function developmentConfig(env: Record<string, string>): UserConfig {
    return withProxyEnvironment(env, () => {
        const factory = viteConfig as unknown as (config: ConfigEnv) => UserConfig;
        return factory({
            command: "serve",
            isPreview: false,
            isSsrBuild: false,
            mode: "development",
        });
    });
}

describe.sequential("operational configuration sanitization", () => {
    it("preserves the docker wrapper and environment value contracts", () => {
        const dockerBuild = fs.readFileSync("docker-build.sh", "utf8");
        expect(dockerBuild).not.toMatch(
            /opencop-infra|opencop-java|prod(?:uction)?[- ]style|prod compose/i,
        );

        const help = execFileSync("bash", ["docker-build.sh", "--help"], {
            encoding: "utf8",
        });
        expect(help).toContain("backward-compatible default: 0.2.0-SNAPSHOT");
        expect(help).not.toMatch(
            /opencop-infra|opencop-java|prod(?:uction)?[- ]style|prod compose/i,
        );
        for (const name of [
            "OPENCOP_IMAGE_TAG",
            "BUILD_MODE",
            "APP_VERSION",
            "BUILD_NODE_OPTIONS",
            "DOCKER_BUILDX",
            "CI",
        ]) {
            expect(help).toContain(name);
        }
        for (const option of ["--clean", "--no-cache", "--progress=MODE", "--help", "-h"]) {
            expect(help).toContain(option);
        }

        const developmentEnv = fs.readFileSync(".env.development", "utf8");
        expect(uncommentedLines(developmentEnv)).toEqual([
            "VITE_APP_TITLE=OpenCOP",
            "VITE_KEYCLOAK_URL=/auth",
            "VITE_API_BASE_URL=/v1/me",
            "VITE_OPENCOP_CORE_API_URL=/api",
            "VITE_WEBSOCKET_URL=/ws",
            "VITE_DEV_PROXY_TARGET=http://localhost:80",
        ]);
        expect(developmentEnv).not.toMatch(/infra project|same as prod|docker compose/i);

        const localExample = fs.readFileSync(".env.development.local.example", "utf8");
        expect(uncommentedLines(localExample)).toEqual([
            "VITE_DEV_PROXY_TARGET_CORE=http://localhost:8078",
            "VITE_DEV_PROXY_TARGET_WS=http://localhost:8087",
        ]);
        expect(localExample).not.toMatch(/docker compose|azurite|not-Docker|toggle/i);
    });

    it("uses a neutral Vite target and preserves both proxy modes", () => {
        const source = fs.readFileSync("vite.config.ts", "utf8");
        expect(source).toContain("const defaultTarget = env.VITE_DEV_PROXY_TARGET;");
        expect(source).not.toMatch(/Traefik|Java dev|doc\.traefik\.io/i);

        const sharedConfig = developmentConfig({
            VITE_DEV_PROXY_TARGET: "http://shared.example.test",
            VITE_DEV_PROXY_TARGET_CORE: "",
            VITE_DEV_PROXY_TARGET_WS: "",
        });
        expect(sharedConfig.server?.proxy?.["/api"]).toMatchObject({
            target: "http://shared.example.test",
        });
        expect(sharedConfig.server?.proxy?.["/ws"]).toMatchObject({
            target: "http://shared.example.test",
            ws: true,
        });
        expect(sharedConfig.server?.proxy?.["/auth"]).toMatchObject({
            changeOrigin: true,
            target: "http://shared.example.test",
        });
        expect(sharedConfig.server?.proxy?.["/api"]).not.toHaveProperty("rewrite");
        expect(sharedConfig.server?.proxy?.["/api"]).not.toHaveProperty("configure");

        const overrideConfig = developmentConfig({
            VITE_DEV_PROXY_TARGET: "http://shared.example.test",
            VITE_DEV_PROXY_TARGET_CORE: "http://core.example.test",
            VITE_DEV_PROXY_TARGET_WS: "http://ws.example.test",
        });
        const apiProxy = overrideConfig.server?.proxy?.["/api"];
        expect(apiProxy).toMatchObject({ target: "http://core.example.test" });
        expect(typeof (apiProxy as { rewrite?: unknown }).rewrite).toBe("function");
        expect((apiProxy as { rewrite: (path: string) => string }).rewrite("/api/items")).toBe(
            "/items",
        );
        expect(overrideConfig.server?.proxy?.["/ws"]).toMatchObject({
            target: "http://ws.example.test",
            ws: true,
        });
        expect(overrideConfig.server?.proxy?.["/auth"]).toMatchObject({
            changeOrigin: true,
            target: "http://shared.example.test",
        });

        let proxyRequestHandler:
            | ((request: { setHeader: (name: string, value: string) => void }) => void)
            | undefined;
        const configure = (
            apiProxy as {
                configure: (proxy: {
                    on: (event: string, handler: typeof proxyRequestHandler) => void;
                }) => void;
            }
        ).configure;
        configure({
            on: (event, handler) => {
                expect(event).toBe("proxyReq");
                proxyRequestHandler = handler;
            },
        });
        const setHeader = vi.fn();
        expect(proxyRequestHandler).toBeTypeOf("function");
        proxyRequestHandler?.({ setHeader });
        expect(setHeader).toHaveBeenCalledWith("X-Forwarded-Prefix", "/api");
    });

    it("keeps Docker and Caddy configuration provider-neutral and runnable", () => {
        const dockerfile = fs.readFileSync("docker/Dockerfile", "utf8");
        const dockerInstructions = uncommentedLines(dockerfile).map((line) => line.trim());
        expect(dockerfile).not.toMatch(
            /ci\/e2e-base|\.gitlab-ci|latest LTS|Cloudflare|prod\/demo|Demo \/ production-style/i,
        );
        // These are the only stages, in this order. Every registry base image
        // is pinned by digest; the compliance toolkit image comes from CI, which
        // names it by its release tag. The shipped image is the Debian runtime stage, or
        // in CI the same stage with /licenses added; the plugin stages are a separate
        // target the runtime never copies from. An added stage fails here until this
        // list is updated with it.
        const fromInstructions = dockerInstructions.filter((line) => /^FROM\s/i.test(line));
        const expectedFroms = [
            /^FROM node:24\.22\.3-alpine@sha256:[0-9a-f]{64} AS manifests$/,
            /^FROM node:24\.22\.3-alpine@sha256:[0-9a-f]{64} AS deps$/,
            /^FROM deps AS plugins-build$/,
            /^FROM scratch AS plugins$/,
            /^FROM deps AS build$/,
            /^FROM caddy:2\.11-alpine@sha256:[0-9a-f]{64} AS caddy$/,
            /^FROM debian:trixie-slim@sha256:[0-9a-f]{64} AS runtime$/,
            /^FROM scratch AS third-party-notices$/,
            /^FROM \$\{COMPLIANCE_TOOLS_IMAGE\} AS compliance$/,
            /^FROM runtime AS runtime-licensed$/,
            /^FROM \$\{FINAL_STAGE\}$/,
        ];
        expect(fromInstructions).toHaveLength(expectedFroms.length);
        expectedFroms.forEach((from, index) => expect(fromInstructions[index]).toMatch(from));
        // Without CI's inputs the build ships the runtime stage, without /licenses.
        expect(dockerInstructions).toContain("ARG COMPLIANCE_TOOLS_IMAGE=scratch");
        expect(dockerInstructions).toContain("ARG FINAL_STAGE=runtime");
        for (const instruction of [
            "RUN npm ci",
            "RUN npm exec vite -- build --mode ${BUILD_MODE}",
            "RUN node scripts/plugin-build/build-plugins.ts --mode ${BUILD_MODE} --out /plugins-out \\",
            "COPY --from=build /app/dist /usr/share/caddy/",
            "COPY --from=caddy /usr/bin/caddy /usr/bin/caddy",
            "USER nobody",
            'CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]',
        ]) {
            expect(dockerInstructions).toContain(instruction);
        }
        // The image ships no plugins: only the plugins target copies from the plugin build.
        expect(dockerInstructions.filter((line) => /^COPY --from=plugins/.test(line))).toEqual([
            "COPY --from=plugins-build /plugins-out /",
        ]);
        expect(dockerInstructions.some((line) => /com\.opencop\.image\.web-plugins/.test(line))).toBe(false);
        // Every workspace takes the image's version after the source is copied in and
        // before anything is built, so plugins built for the image report it too.
        const stamp = dockerInstructions.indexOf(
            'npm pkg set "version=$APP_VERSION" --workspaces --include-workspace-root; \\',
        );
        expect(stamp).toBeGreaterThan(dockerInstructions.indexOf("COPY . ."));
        expect(stamp).toBeLessThan(
            dockerInstructions.indexOf("RUN npm exec vite -- build --mode ${BUILD_MODE}"),
        );
        expect(stamp).toBeLessThan(
            dockerInstructions.indexOf(
                "RUN node scripts/plugin-build/build-plugins.ts --mode ${BUILD_MODE} --out /plugins-out \\",
            ),
        );

        const caddyfile = fs.readFileSync("docker/Caddyfile", "utf8");
        const caddyDirectives = uncommentedLines(caddyfile).map((line) => line.trim());
        expect(caddyfile).toContain("# TLS is terminated by an upstream proxy when TLS is used");
        expect(caddyfile).not.toContain("Cloudflare");
        for (const directive of [
            "auto_https off",
            "admin off",
            "persist_config off",
            "root * /usr/share/caddy",
            "rewrite @spa /index.html",
            "file_server",
        ]) {
            expect(caddyDirectives).toContain(directive);
        }
    });

    it("documents the active overrides and active npm audit exceptions", () => {
        const lockPolicyAllowlist: { name: string; version: string }[] = JSON.parse(
            fs.readFileSync("scripts/check-npm-lock-policy.allowlist.json", "utf8"),
        );

        // maplibre-gl (GHSA-jrc7-96c5-q579): 5.24.1 carries the backported fix, but
        // the advisory's range still flags every 5.x release.
        // See the "Active npm audit Allowlist Entries" section of the guide.
        const auditAllowlist = JSON.parse(
            fs.readFileSync("scripts/check-npm-audit-allowlist.json", "utf8"),
        );
        expect(
            auditAllowlist
                .map((entry: { package: string; id: string }) => `${entry.package}:${entry.id}`)
                .sort(),
        ).toEqual(["maplibre-gl:GHSA-jrc7-96c5-q579"]);

        const guide = fs.readFileSync("DEPENDENCY-OVERRIDES.md", "utf8");
        expect(guide).not.toMatch(
            /### react-router|## Accepted Advisories|opencop\/opencop-web[#|!]/,
        );

        const sectionAfter = (heading: string) => guide.split(heading, 2)[1]?.split(/\n## /, 1)[0];

        // Every lockfile-policy exception is documented under its own heading, and none is left
        // documented after its entry is removed.
        const lockPolicyExceptions = sectionAfter("## Active Lockfile-Policy Allowlist Entries");
        expect(lockPolicyExceptions?.match(/^### .+$/gm) ?? []).toEqual(
            lockPolicyAllowlist.map(({ name, version }) => `### ${name} → ${version}`),
        );

        const activeOverrides = sectionAfter("## Active Overrides");
        expect(activeOverrides?.match(/^### .+$/gm)).toEqual([
            "### fflate → 0.8.3",
            "### @chakra-ui/cli › zod → $zod",
            "### @typescript-eslint/typescript-estree › minimatch → ^11.0.8",
            "### replace-in-file › glob → ^14.0.6",
            "### @luma.gl/gltf › @loaders.gl/textures → 4.5.4",
        ]);

        const auditExceptions = sectionAfter("## Active npm audit Allowlist Entries");
        expect(auditExceptions?.match(/^### .+$/gm)).toEqual([
            "### maplibre-gl — GHSA-jrc7-96c5-q579",
        ]);
    });
});
