// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { definePlugin, translationsFrom, type PluginModule } from "@opencop/contributions/plugin";
import packageJson from "../package.json";
import { installMilSymbols } from "./ui/install-mil-symbols.tsx";
import { SYMBOL_FILTER_FIELDS } from "./filter/symbol-fields.util.ts";

/**
 * MIL-STD-2525 symbols: the Symbol tool, its editor, the `symbol` element mapper and the
 * SIDC filter fields, on the shared open `@opencop/mil-std-core` plus this plugin's own
 * rules (`core/`). A standard (open-source) plugin: it imports no other plugin.
 */
const milSymbolsPlugin: PluginModule = definePlugin({
    manifest: {
        id: "opencop.mil-symbols",
        name: "MIL-STD Symbols",
        version: packageJson.version,
        description: "MIL-STD-2525 symbols, placed and edited on the map and filtered by code.",
        author: "OpenCOP",
        legacyTypes: ["symbol"],
    },

    install(ctx) {
        for (const bundle of translationsFrom(
            import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
        ))
            ctx.registerTranslations(bundle);
        installMilSymbols(ctx);
        for (const field of SYMBOL_FILTER_FIELDS) ctx.registerFilterField(field);
    },
});

export default milSymbolsPlugin;
