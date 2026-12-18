// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The host's side of runtime plugin loading, as a Vite plugin.
//
// Build: one facade module per provided specifier, emitted as its own entry so the host and the
// facade share one module instance; an import map in every page that maps each specifier to its
// facade; a guard that no module under `plugins/` is bundled into the host; and the host's own
// plugin index, `plugins/index.json`, which lists no plugin (the image ships none).
//
// Serve (dev, stacks in Vite mode, CI e2e, perf): `/plugins/index.json` built from the
// `plugins/*` folders with each entry served from source (hot reload kept), plus an operator's
// prebuilt plugins from `OPENCOP_WEB_PLUGIN_DIR` under `/plugins/external/`, checked by the same
// rules the container applies.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";
import { hostVersion, pluginFolders } from "./plugin-folders.ts";
import { buildIndexDocument, INDEX_VERSION, type IndexEntry } from "./plugin-index.ts";
import { facadeName, PROVIDED } from "./provided-modules.ts";

const root = path.resolve(import.meta.dirname, "../..");
const VIRTUAL = "\0opencop-provided:";

const EXTERNAL_URL = "/plugins/external";

/**
 * The warning the host's own plugin index carries. The container's start-up step reads the host
 * version from that index and writes the one the web server serves; when the step did not run,
 * the host's index is served as is, and this says why no plugin is listed.
 */
const HOST_INDEX_WARNING = "the start-up step that adds plugins did not run, so no plugin is loaded";

interface AstNode {
    readonly type: string;
    readonly specifiers?: readonly { readonly exported: { readonly name?: string; readonly value?: string } }[];
}

/** Whether `body` (a parsed module) has a default export. */
function hasDefaultExport(body: readonly AstNode[]): boolean {
    return body.some(
        (node) =>
            node.type === "ExportDefaultDeclaration" ||
            (node.type === "ExportNamedDeclaration" &&
                node.specifiers?.some(({ exported }) => (exported.name ?? exported.value) === "default")),
    );
}

/**
 * The host's runtime-plugin wiring. It acts only for a Vite project rooted at this
 * repository — the app — so a config that extends the app's (a test fixture project with a
 * root of its own) gets none of it.
 */
export function opencopPluginHost(): Plugin {
    let command: "build" | "serve" = "serve";
    let active = false;
    return {
        name: "opencop-plugin-host",
        config(config, env) {
            active = path.resolve(config.root ?? process.cwd()) === root;
            if (!active) return;
            command = env.command;
            if (env.command !== "build")
                // Scan the plugins' entries too: nothing in the app imports a plugin, so without
                // them Vite would find the plugins' libraries only when a plugin loads, optimize
                // them late and reload the page.
                return { optimizeDeps: { entries: ["index.html", "plugins/*/src/index.ts"] } };
            const input: Record<string, string> = { index: path.join(root, "index.html") };
            for (const spec of PROVIDED) input[facadeName(spec)] = VIRTUAL + spec;
            return {
                build: {
                    rollupOptions: {
                        input,
                        // A facade's exports are the contract plugins import against.
                        preserveEntrySignatures: "strict",
                        output: {
                            entryFileNames: (chunk) =>
                                chunk.name.startsWith("provided__")
                                    ? "provided/[name]-[hash].js"
                                    : "assets/[name]-[hash].js",
                        },
                    },
                },
            };
        },
        resolveId(id) {
            return active && id.startsWith(VIRTUAL) ? id : null;
        },
        async load(id) {
            if (!active || !id.startsWith(VIRTUAL)) return null;
            const spec = id.slice(VIRTUAL.length);
            const quoted = JSON.stringify(spec);
            // Workspace packages are TypeScript ES modules without a default export.
            if (spec.startsWith("@opencop/")) return `export * from ${quoted};\n`;
            const resolved = await this.resolve(spec, path.join(root, "index.html"));
            if (!resolved) return this.error(`provided module ${spec} does not resolve`);
            const file = resolved.id.replace(/^\0/, "").split("?")[0]!;
            let body: readonly AstNode[] | null = null;
            try {
                body = (this.parse(readFileSync(file, "utf8")) as unknown as { body: AstNode[] }).body;
            } catch {
                body = null;
            }
            const isModule = body?.some((node) => node.type.startsWith("Export") || node.type === "ImportDeclaration");
            if (body && isModule)
                return `export * from ${quoted};\n` + (hasDefaultExport(body) ? `export { default } from ${quoted};\n` : "");
            // CommonJS: `export *` from it exports nothing statically, so its names are listed,
            // read in Node. Its default is `module.exports` itself, never the namespace object,
            // so methods that use `this` keep working.
            const exported = createRequire(path.join(root, "package.json"))(spec) as Record<string, unknown>;
            const names = Object.keys(exported).filter(
                (name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "default" && name !== "__esModule",
            );
            return `import provided from ${quoted};\nexport default provided;\nexport const { ${names.join(", ")} } = provided;\n`;
        },
        generateBundle(_options, bundle) {
            if (!active || command !== "build") return;
            this.emitFile({
                type: "asset",
                fileName: "plugins/index.json",
                source: `${JSON.stringify(
                    { version: INDEX_VERSION, hostVersion: hostVersion(), plugins: [], warnings: [HOST_INDEX_WARNING] },
                    null,
                    2,
                )}\n`,
            });
            const plugins = path.join(root, "plugins") + path.sep;
            for (const chunk of Object.values(bundle)) {
                if (chunk.type !== "chunk") continue;
                const leaked = Object.keys(chunk.modules).filter((id) => id.replace(/^\0/, "").startsWith(plugins));
                if (leaked.length > 0)
                    this.error(
                        `the host bundle holds plugin code (${leaked.slice(0, 3).join(", ")}); plugins load at run time, never through a host import`,
                    );
            }
        },
        transformIndexHtml: {
            order: "post",
            handler(html, ctx) {
                if (!active) return html;
                const imports: Record<string, string> = {};
                if (ctx.bundle) {
                    for (const chunk of Object.values(ctx.bundle)) {
                        if (chunk.type !== "chunk" || !chunk.isEntry) continue;
                        const spec = PROVIDED.find((candidate) => facadeName(candidate) === chunk.name);
                        if (spec) imports[spec] = `/${chunk.fileName}`;
                    }
                } else {
                    // Dev: a prebuilt plugin's bare imports go to the facades Vite serves, which
                    // import through the same URLs the app does, so the instances are the app's.
                    for (const spec of PROVIDED) imports[spec] = `/@id/__x00__opencop-provided:${spec}`;
                }
                const map = `<script type="importmap">${JSON.stringify({ imports })}</script>`;
                // The map must precede every module script.
                return html.replace("<head>", `<head>\n    ${map}`);
            },
        },
        configureServer(server) {
            if (!active) return;
            const external = process.env.OPENCOP_WEB_PLUGIN_DIR;
            server.middlewares.use((req, res, next) => {
                const url = req.url?.split("?")[0] ?? "";
                if (url === "/plugins/index.json") {
                    const version = hostVersion();
                    const bundled = pluginFolders().map((plugin): IndexEntry => ({
                        id: plugin.id,
                        version: plugin.version,
                        builtAgainst: version,
                        source: "bundled",
                        entryUrl: `/plugins/${plugin.dir}/${plugin.entry.replace(/^\.\//, "")}`,
                    }));
                    const document = buildIndexDocument({
                        hostVersion: version,
                        bundled,
                        external,
                        orderFolders: [external, path.join(root, "plugins")],
                        externalUrl: EXTERNAL_URL,
                    });
                    for (const warning of document.warnings)
                        server.config.logger.warn(`opencop-web-plugins: ${warning}`, { timestamp: true });
                    res.setHeader("Content-Type", "application/json");
                    res.setHeader("Cache-Control", "no-store");
                    res.end(JSON.stringify(document));
                    return;
                }
                if (external && url.startsWith(`${EXTERNAL_URL}/`)) {
                    // A prebuilt plugin is served as plain files, never transformed by Vite.
                    // A dot file or folder (`.npmrc`, `..data`) is never served, and neither is a
                    // file at the top of the folder (an archive, the order file): as in the container.
                    const relative = decodeURIComponent(url.slice(EXTERNAL_URL.length + 1));
                    const segments = relative.split("/");
                    const hidden = segments.length < 2 || segments.some((segment) => segment.startsWith("."));
                    const file = path.resolve(external, relative);
                    if (hidden || !file.startsWith(path.resolve(external) + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
                        res.statusCode = 404;
                        res.end();
                        return;
                    }
                    res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : "application/octet-stream");
                    res.setHeader("Cache-Control", "no-cache");
                    createReadStream(file).pipe(res);
                    return;
                }
                next();
            });
        },
    };
}
