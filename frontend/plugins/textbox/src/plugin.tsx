// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { definePlugin, translationsFrom, type PluginModule } from "@opencop/contributions/plugin";
import packageJson from "../package.json";
import { installTextBox } from "./ui/install-textbox.tsx";

/**
 * A rectangle carrying operator-authored text. Owns the `textbox` element type;
 * only the wire decode is shared, as there is no mapper contribution kind.
 */
const textBoxPlugin: PluginModule = definePlugin({
    manifest: {
        id: "opencop.textbox",
        name: "Textbox",
        version: packageJson.version,
        description: "A rectangle that holds operator-authored text, grown to fit it.",
        author: "OpenCOP",
        legacyTypes: ["textbox"],
    },

    install(ctx) {
        for (const bundle of translationsFrom(
            import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
        ))
            ctx.registerTranslations(bundle);
        installTextBox(ctx);
    },
});

export default textBoxPlugin;
