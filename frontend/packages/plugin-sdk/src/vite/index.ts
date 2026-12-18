// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/plugin-sdk/vite` — the Vite plugin that builds an OpenCOP plugin bundle:
 *
 *     import { opencopPlugin } from "@opencop/plugin-sdk/vite";
 *     export default defineConfig({
 *         plugins: [react(), opencopPlugin()],
 *         build: { lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js" } },
 *     });
 *
 * Every module the OpenCOP release provides (its import map's specifiers) is left as a bare
 * import, so the plugin shares the host's single React, Chakra, i18next and `@opencop/*`
 * instances; everything else is bundled. The build fails on an import of a module only the
 * host may use (deck.gl, luma.gl, `@opencop/api`, …) or of a provided package's subpath the
 * release does not provide, naming it — instead of the browser failing at load.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { isPackageSpecifier, refusalFor } from "./provided.ts";

export { isHostInternal, isPackageSpecifier, packageOf, refusalFor } from "./provided.ts";
export {
    declaredIdOf,
    entryOf,
    isPluginId,
    leavesFolder,
    majorMinor,
    PLUGIN_ID,
    RELEASE_PEER,
    releaseOf,
} from "./plugin-package.ts";

export interface OpencopPluginOptions {
    /**
     * The release's provided specifiers. Defaults to the list this SDK release ships
     * (`provided.json`, generated from the release's import map).
     */
    readonly provided?: readonly string[];
    /** Called with the provided specifiers the build left external, once it is done. */
    readonly onProvided?: (used: readonly string[]) => void;
}

/** The provided list this SDK release ships, beside its built files. */
function shippedProvided(): string[] {
    const here = dirname(fileURLToPath(import.meta.url));
    return JSON.parse(readFileSync(join(here, "provided.json"), "utf8")) as string[];
}

export function opencopPlugin(options: OpencopPluginOptions = {}): Plugin {
    const provided = options.provided ?? shippedProvided();
    const exact = new Set(provided);
    const used = new Set<string>();
    const refusals = new Set<string>();
    return {
        name: "opencop-plugin",
        enforce: "pre",
        apply: "build",
        buildStart() {
            used.clear();
            refusals.clear();
        },
        resolveId(id, importer) {
            if (!importer || !isPackageSpecifier(id)) return null;
            if (exact.has(id)) {
                used.add(id);
                return { id, external: true };
            }
            const refusal = refusalFor(id, provided);
            if (refusal) refusals.add(refusal);
            return null;
        },
        buildEnd() {
            if (refusals.size > 0) this.error([...refusals].join("; "));
            options.onProvided?.([...used].sort());
        },
    };
}
