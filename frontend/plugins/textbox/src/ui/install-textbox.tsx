// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ElementTypeRegistration, ToolbarItemContribution } from "@opencop/contributions";
import type { WireMessage } from "../wire-message";
import { TEXTBOX_DECODERS } from "../textbox-decoders";
import type { ElementMapper } from "@opencop/contributions";
import type { Element } from "@opencop/elements";
import { ELEMENT_STORE_ID, kits, type ToolDescriptor } from "@opencop/tools";
import { MdTextFields } from "react-icons/md";
import { TextBoxElementMapper } from "./TextBoxElementMapper";
import { TextBoxToolEditor } from "./TextBoxToolEditor";
import { textBoxEditModel } from "./textbox-edit-model";
import { TEXTBOX_TOOL_ID, TEXTBOX_TYPE, textBoxGrammar } from "./textbox-tools";
import { textBoxStyleSpecs } from "./textbox-style-specs";

/** Structural, so the host context and the SDK's both satisfy it. */
interface TextBoxInstallContext {
    registerElementType(registration: ElementTypeRegistration<WireMessage>): unknown;
    registerTool(tool: ToolDescriptor): unknown;
    registerToolbarItem(item: ToolbarItemContribution): unknown;
    registerElementMapper<E extends Element = Element, S = undefined>(
        mapper: ElementMapper<E, S>,
    ): unknown;
}

/** Owns the `textbox` element type: decoders and style, tool, toolbar button, editor and element mapper. */
export function installTextBox(ctx: TextBoxInstallContext): void {
    ctx.registerElementType({ ...TEXTBOX_DECODERS, style: textBoxStyleSpecs });
    ctx.registerTool({
        id: TEXTBOX_TOOL_ID,
        produces: { store: ELEMENT_STORE_ID, type: TEXTBOX_TYPE },
        // The rectangle kit, with a corner drag that keeps the box's first edge
        // in slots 0 and 1 and re-grows the box to hold its text.
        draw: { ...kits.rectangle, editModel: textBoxEditModel, grammar: textBoxGrammar },
        editor: TextBoxToolEditor,
    });
    ctx.registerToolbarItem({
        id: TEXTBOX_TOOL_ID,
        toolId: TEXTBOX_TOOL_ID,
        label: "Textbox",
        labelKey: "textbox:toolbar.textbox",
        icon: MdTextFields,
    });

    // No `preview`: the thumbnail helper the shapes use is host source, so the
    // events panel shows its placeholder instead. No `textSetting` either — the
    // content is the object, not a label about it, so it has no Map Settings
    // toggle and survives labels being turned off.
    ctx.registerElementMapper(new TextBoxElementMapper());
}
