// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Builds every `plugins/<dir>` into an installable plugin folder, `<out>/<dir>/`: its built
// ES module under `dist/` (the provided modules left as bare imports for the host's import map)
// and a `package.json` that names it, its entry file and the OpenCOP release it was built for.
// That is the folder an operator gets by unpacking a plugin package, ready to copy into a web
// plugin folder (the container's `/usr/share/caddy/plugins/external`, or the dev server's
// `OPENCOP_WEB_PLUGIN_DIR`).
//
//   node scripts/plugin-build/build-plugins.ts [--mode <mode>] [--out <folder>]
//
// `--out` defaults to `dist-plugins/` and may not be inside `dist/`: the web image ships no
// plugins, so no build puts one into the web root.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import react from "@vitejs/plugin-react";
import { opencopPlugin } from "@opencop/plugin-sdk/vite";
import { build, type Rollup } from "vite";
import { hostVersion, pluginFolders } from "./plugin-folders.ts";
import { PROVIDED } from "./provided-modules.ts";

const root = path.resolve(import.meta.dirname, "../..");
const { values } = parseArgs({
    options: {
        mode: { type: "string", default: "production" },
        out: { type: "string", default: "dist-plugins" },
    },
});
const out = path.resolve(root, values.out);
const fromWebRoot = path.relative(path.join(root, "dist"), out);
if (!fromWebRoot.startsWith("..") && !path.isAbsolute(fromWebRoot)) {
    console.error(`build-plugins: --out ${values.out} is inside dist/, the web root; choose a folder outside it`);
    process.exit(1);
}
const version = hostVersion();
for (const plugin of pluginFolders()) {
    let used: readonly string[] = [];
    const started = performance.now();
    const folder = path.join(out, plugin.dir);
    const output = (await build({
        configFile: false,
        root: path.join(root, "plugins", plugin.dir),
        mode: values.mode,
        logLevel: "warn",
        publicDir: false,
        // The SDK's own plugin, as an outside author's build uses it.
        plugins: [react(), opencopPlugin({ provided: PROVIDED, onProvided: (names) => (used = names) })],
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        build: {
            outDir: path.join(folder, "dist"),
            emptyOutDir: true,
            lib: { entry: path.join(root, "plugins", plugin.dir, plugin.entry), formats: ["es"] },
            rollupOptions: {
                output: {
                    entryFileNames: "index-[hash].js",
                    chunkFileNames: "[name]-[hash].js",
                    assetFileNames: "[name]-[hash][extname]",
                },
            },
        },
    })) as Rollup.RollupOutput | Rollup.RollupOutput[];
    const entry = [output]
        .flat()
        .flatMap(({ output: files }) => files)
        .find((file): file is Rollup.OutputChunk => file.type === "chunk" && file.isEntry);
    if (!entry) throw new Error(`${plugin.name}: the build produced no entry module`);
    const pkg = {
        name: plugin.name,
        version: plugin.version,
        type: "module",
        exports: { ".": `./dist/${entry.fileName}` },
        peerDependencies: { "@opencop/contributions": version },
        opencop: { plugin: { id: plugin.id } },
    };
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, "package.json"), `${JSON.stringify(pkg, null, 4)}\n`);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
        `${plugin.name}: ${seconds} s, ${path.relative(root, folder)}/dist/${entry.fileName}; provided: ${used.join(", ")}`,
    );
}
