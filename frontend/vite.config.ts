// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { execSync } from "child_process";
import { readFileSync, type Stats, unwatchFile, watchFile } from "fs";
import path from "path";
import debounce from "lodash/debounce.js";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { opencopPluginHost } from "./scripts/plugin-build/vite-plugin";
import { VERSION } from "./scripts/app-version.mjs";

/** How long `node_modules/.package-lock.json` must stay unchanged before the restart. */
const REINSTALL_SETTLE_MS = 3000;

/**
 * Restarts the dev server once `node_modules` has been reinstalled under it.
 *
 * `npm ci` deletes `node_modules`, and with it the pre-bundled dependencies in
 * `node_modules/.vite/deps`. A running server still holds the old pre-bundle
 * metadata, so any pre-bundled dependency it has not already served from memory
 * fails with 504 "Outdated Optimize Dep" and the app loads as a blank page.
 * A restart pre-bundles again; connected browsers reload when the server returns.
 *
 * npm rewrites `node_modules/.package-lock.json` near the end of every install,
 * including one that changes nothing, and Vite uses that file to decide whether
 * its pre-bundles are current. Vite's own watcher ignores `node_modules`, so this
 * polls the file. While the file is missing (an install is under way) nothing
 * happens; once it exists and has not changed for {@link REINSTALL_SETTLE_MS},
 * the server restarts once.
 *
 * npm writes the file before the root `postinstall` script runs `patch-package`.
 * The quiet period is a timing margin, not a guarantee, that the patches land
 * before the new pre-bundle reads the packages: a `postinstall` that takes longer
 * than the quiet period to apply them would pre-bundle unpatched code.
 */
function restartOnReinstall(): Plugin {
  return {
    name: "opencop-restart-on-reinstall",
    apply: "serve",
    configureServer(server) {
      const { httpServer } = server;
      // In middleware mode the host owns the server lifecycle.
      if (!httpServer) return;

      const lockfile = path.join(server.config.root, "node_modules/.package-lock.json");
      const restart = debounce(() => {
        server.config.logger.info("node_modules was reinstalled, restarting the dev server", {
          timestamp: true,
        });
        // Vite catches config errors during a restart but not a failed listen.
        server.restart().catch((error: unknown) => {
          server.config.logger.error(`Restart after reinstall failed: ${String(error)}`, {
            timestamp: true,
          });
        });
      }, REINSTALL_SETTLE_MS);
      const onLockfileChange = (current: Stats): void => {
        // watchFile reports a missing file as zeroed stats.
        if (current.mtimeMs === 0) {
          restart.cancel();
          return;
        }
        restart();
      };

      watchFile(lockfile, { interval: 1000 }, onLockfileChange);
      httpServer.once("close", () => {
        restart.cancel();
        unwatchFile(lockfile, onLockfileChange);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  console.log(`mode=${mode},NODE_ENV=${process.env.NODE_ENV}`);

  let buildSha = process.env.BUILD_GIT_SHA || "unknown";
  if (buildSha === "unknown") {
    try {
      buildSha = execSync("git rev-parse --short HEAD", {
        stdio: ["pipe", "pipe", "pipe"],
        encoding: "utf-8",
      }).trim();
    } catch {
      // git unavailable — fallback to "unknown"
    }
  }
  // Expose to import.meta.env via Vite's env loader; defining
  // `import.meta.env.VITE_BUILD_SHA` directly under `define` is unreliable
  // because Vite's own env replacement runs after define.
  process.env.VITE_BUILD_SHA = buildSha;

  // The same rule as scripts/derive-app-version.sh: APP_VERSION when set, else the root
  // package.json version, so a dev server and a local build carry the development version.
  const appVersion =
    process.env.APP_VERSION ||
    (JSON.parse(readFileSync(path.join(import.meta.dirname, "package.json"), "utf8")) as { version?: string })
      .version ||
    "";
  delete process.env.VITE_APP_VERSION;
  if (VERSION.test(appVersion)) {
    process.env.VITE_APP_VERSION = appVersion;
  }

  return {
    plugins: [
      react(),
      restartOnReinstall(),
      // Plugins load at run time: the import map and provided modules, and in dev the plugin index.
      opencopPluginHost(),
      {
        name: "opencop-index-html-build-comment",
        transformIndexHtml(html) {
          const parts: string[] = [];
          if (process.env.VITE_APP_VERSION) {
            parts.push(`appVersion: ${process.env.VITE_APP_VERSION}`);
          }
          parts.push(`build: ${buildSha}`);

          return html.replace(
            "</head>",
            `  <!-- opencop-web ${parts.join(", ")} -->\n  </head>`,
          );
        },
      },
    ],
    define: {
      global: "globalThis",
    },
    resolve: {
      alias: {
        "~": new URL("./packages/app/src", import.meta.url).pathname,
      },
    },
    ...(mode === "development" &&
      (() => {
        // by default `VITE_*` env vars are not available here but we need them for the `target`s
        const env = loadEnv(mode, process.cwd(), "");

        // Default: route all proxied requests through one shared target.
        // Override: set VITE_DEV_PROXY_TARGET_CORE or _WS in .env.development.local
        //           to route those requests directly to locally running services.
        const defaultTarget = env.VITE_DEV_PROXY_TARGET;
        const coreTarget = env.VITE_DEV_PROXY_TARGET_CORE || defaultTarget;
        const wsTarget = env.VITE_DEV_PROXY_TARGET_WS || defaultTarget;

        // A direct core target receives the path without the shared /api prefix.
        const stripApiPrefix = coreTarget !== defaultTarget;

        return {
          server: {
            cors: false,
            // Listen on all addresses (dual-stack) so the dev server is reachable
            // over both IPv4 (127.0.0.1) and IPv6 (::1) loopback. Vite's default
            // binds IPv6-only here, which breaks IPv4-only clients (automation
            // browsers / curl that resolve `localhost` → 127.0.0.1).
            host: true,
            port: 3000,
            proxy: {
              "/api": {
                target: coreTarget,
                ...(stripApiPrefix && {
                  rewrite: (path: string) => path.replace(/^\/api/, ""),
                  // Preserve the removed route prefix so the upstream can build routed redirects.
                  configure: (proxy) => {
                    proxy.on("proxyReq", (proxyReq) => {
                      proxyReq.setHeader("X-Forwarded-Prefix", "/api");
                    });
                  },
                }),
              },
              "/ws": {
                target: wsTarget,
                ws: true,
              },
              "/auth": {
                target: defaultTarget,
                changeOrigin: true,
              },
            },
          },
        };
      })()),
  };
});
