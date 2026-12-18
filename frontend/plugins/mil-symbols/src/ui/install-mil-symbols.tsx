// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ElementTypeRegistration, ToolbarItemContribution } from "@opencop/contributions";
import type { WireMessage } from "../wire-message";
import { SYMBOL_DECODERS } from "../symbol-decoders";
import { VscSymbolConstant } from "react-icons/vsc";
import type { Element, SymbolElement } from "@opencop/elements";
import { cachedImage } from "@opencop/ui";
import { ELEMENT_STORE_ID } from "@opencop/tools";
import type { ToolDescriptor, ToolParams } from "@opencop/tools";
import type { ElementMapper } from "@opencop/contributions";
import { Capability, Renderer, defaultSymbolSidc } from "../core";
import { MilSymbolMapper, type MilSymbolState } from "../map/MilSymbolMapper";
import { SymbolToolEditor } from "./SymbolToolEditor";
import { readSymbolParams, symbolGrammarFromSIDC } from "./symbol-tools";
import { createMilSymbolsStores, MilSymbolsProvider } from "./MilSymbolsContext";

/**
 * The registration surface the symbols subject uses. Structural, naming neither the
 * host's `ContributionContext` nor the plugin's `PluginInstallContext` — both satisfy it.
 *
 * It declares no `editModel`: a `symbol` element edits under the host's generic
 * vertex-drag model.
 */
interface MilSymbolsInstallContext {
    registerElementType(registration: ElementTypeRegistration<WireMessage>): unknown;
    registerTool(tool: ToolDescriptor): unknown;
    registerToolbarItem(item: ToolbarItemContribution): unknown;
    registerElementMapper<E extends Element, S>(mapper: ElementMapper<E, S>): unknown;
}

/**
 * The symbols subject: MIL-STD symbols. It contributes its full concern set — the `symbol`
 * element type (decoders, commit bookkeeping), the Symbol draw tool (grammar, editor) and its
 * toolbar button, and the `symbol` scene mapper —
 * through the structural {@link MilSymbolsInstallContext}.
 *
 * Each install makes its own state, the recents and favorites and the editor panel's
 * preferences, and hands it to what it registers: the commit bookkeeping by closure, the editor
 * through {@link MilSymbolsProvider}. Its stores are persisted, so each install loads what the
 * last one saved.
 */
export function installMilSymbols(ctx: MilSymbolsInstallContext): void {
    const stores = createMilSymbolsStores();
    // Made once per install, not per render: its identity holds for the whole install.
    const Editor = () => (
        <MilSymbolsProvider stores={stores}>
            <SymbolToolEditor />
        </MilSymbolsProvider>
    );

    ctx.registerElementType({
        ...SYMBOL_DECODERS,
        // Record the saved symbol in the plugin's own recents.
        onCommit: (element) => {
            const code = element.getCode();
            if (!code) return;
            stores.history.getState().addRecent({
                sidc: code,
                modifiers: { ...(element.getModifiers() as Record<string, string>) },
            });
        },
    });
    ctx.registerTool({
        id: "symbolTool",
        produces: { store: ELEMENT_STORE_ID, type: "symbol" },
        // Params-derived: the SIDC lives in the tool's own `toolParams` slice, so
        // the element is created with its final code instead of being seeded
        // afterwards by the editor.
        draw: {
            grammar: (params: ToolParams) =>
                symbolGrammarFromSIDC(readSymbolParams(params).sidc ?? defaultSymbolSidc()),
        },
        editor: Editor,
    });
    ctx.registerToolbarItem({
        id: "symbolTool",
        toolId: "symbolTool",
        label: "Symbol",
        labelKey: "mil-symbols:toolbar.symbol",
        icon: VscSymbolConstant,
    });

    // The events-panel thumbnail is the SIDC preview image, decoded once per code. A
    // code the Symbol tool cannot draw shows the Not Found marker.
    const symbol = new MilSymbolMapper();
    ctx.registerElementMapper<SymbolElement, MilSymbolState>({
        type: symbol.type,
        selector: symbol.selector,
        map: (element, size) => symbol.map(element, size),
        preview: (element) => {
            const code = element.getCode() ?? "";
            const url = Capability.symbolCapable(code)
                ? Renderer.renderPreview(code)
                : Renderer.notFoundPreview();
            return url ? cachedImage(url) : null;
        },
        textSetting: { labelKey: "mil-symbols:textLabels.symbol" },
    });
}
