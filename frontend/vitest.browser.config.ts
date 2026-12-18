// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";

export default defineConfig({
    optimizeDeps: {
        include: [
            "react/jsx-dev-runtime",
            "wgsl_reflect",
            "@luma.gl/core",
            "@luma.gl/engine",
            "@luma.gl/webgl",
            "@luma.gl/webgpu",
            "@luma.gl/shadertools",
            "@deck.gl/core",
            "@deck.gl/layers",
            "@deck.gl/test-utils",
            "@deck.gl/geo-layers",
            "@loaders.gl/wms",
            "@loaders.gl/loader-utils",
            // Pre-bundled so a cold cache does not re-optimise them mid-run and reload a test.
            "react-dom/client",
            "eventemitter3",
            "dexie",
            "zustand/react/shallow",
            "protobufjs/minimal.js",
        ],
    },
    test: {
        globals: true,
        env: {
            VITE_KEYCLOAK_URL: "http://localhost:8070",
            VITE_OPENCOP_CORE_API_URL: "http://localhost/api",
            VITE_WEBSOCKET_URL: "ws://localhost:8083",
        },
        // Browser-mode tests use the `.browser.test.ts` suffix to keep them
        // out of the fast happy-dom suite. Add this suffix to any test that
        // needs a real DOM / canvas / WebGL context (i.e. anything using
        // `@deck.gl/test-utils`).
        include: ["{packages,plugins}/**/*.browser.test.ts"],
        exclude: ["**/node_modules/**", "**/dist/**", "**/e2e/**"],
        browser: {
            enabled: true,
            provider: playwright(),
            screenshotFailures: false,
            headless: true,
            instances: [{ browser: "chromium" }],
        },
    },
    resolve: {
        alias: {
            "~": new URL("./packages/app/src", import.meta.url).pathname,
            "maplibre-gl-real": new URL(
                "./node_modules/maplibre-gl/dist/maplibre-gl.js",
                import.meta.url,
            ).pathname,
            "maplibre-gl": new URL(
                "./packages/app/src/features/map/maplibre-gl-mock.ts",
                import.meta.url,
            ).pathname,
        },
    },
});
