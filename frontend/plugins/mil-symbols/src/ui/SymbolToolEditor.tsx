// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useMemo, type ReactElement } from "react";
import { Capability, SIDC, defaultSymbolSidc } from "../core";
import { Element, IconStyle, Symbol } from "@opencop/elements";
import { mergeStoredExtension } from "@opencop/mil-std-core";
import { useEditOrigin } from "@opencop/mil-std-core/editor";
import { useToolSession } from "@opencop/tools";
import { ReadOnlyNotice } from "./ReadOnlyNotice";
import { SymbolEditor } from "./SymbolEditor";
import { readSymbolParams } from "./symbol-tools";

/**
 * The symbol tool's toolbar editor — this plugin's own binding of {@link SymbolEditor}
 * to the element being drawn.
 *
 * Registered as the `editor` on its `symbolTool` descriptor, so the
 * toolbar renders it without knowing anything about symbols. This collapses the
 * two stacked toolbar-side adapters that previously wrapped this editor from the
 * other side of the feature boundary.
 *
 * The active SIDC lives in the session's opaque `params` bag — the tool's own
 * state. It used to live in `SymbolDefaults.sidc`, a
 * mutable global inside `@opencop/elements` that the websocket decode path also
 * read, which made a wire event with no symbol render as whatever the operator
 * last picked.
 *
 * Because `symbolTool` now builds its element *from* those params, a newly drawn
 * symbol already carries the right code and there is nothing to seed after the
 * fact — which is what removed the previous "initialize each element once"
 * effect and its tracking ref.
 */
export function SymbolToolEditor(): ReactElement {
    const { draft, params: toolParams, setParams, invalidate } = useToolSession();
    // The symbol tool produces into the element store, so its draft is an element.
    const element = draft instanceof Element ? draft : null;

    const code = element && Symbol.is(element) ? element.getCode() : undefined;
    const originCode = useEditOrigin(element, code);

    // Prefer the element being drawn/edited; otherwise the tool's current SIDC.
    // Memoised so the fallback doesn't mint a fresh SIDC on every render.
    const defaultValue = useMemo(
        () =>
            code
                ? SIDC.fromString(code)
                : (readSymbolParams(toolParams).sidc ?? defaultSymbolSidc()),
        [code, toolParams],
    );

    const handleSymbolChange = useCallback(
        (sidc: SIDC) => {
            setParams({ ...toolParams, sidc });

            if (!element || !Symbol.is(element)) return;
            const target = element;
            target.setCode(mergeStoredExtension(sidc, originCode));
            // The style carries size/angle only — the icon is resolved from
            // `code` at render time — so re-derive it from the current style
            // rather than from the SIDC.
            const style = target.getStyle();
            target.setStyle(new IconStyle({ size: style.getSize(), angle: style.getAngle() }));
            invalidate(target, "getIcon");
        },
        [element, originCode, toolParams, setParams, invalidate],
    );

    // A 2525C code (a TAK track's) draws, but the editor works on 20-digit SIDCs: editing
    // would replace the track's code. One no library draws shows the Not Found marker, so it
    // reads as not found here too.
    if (code && Capability.isLegacy2525C(code)) {
        return (
            <ReadOnlyNotice
                reason={Capability.symbolCapable(code) ? "legacy-2525c" : "not-found"}
            />
        );
    }
    // A code the Symbol tool cannot draw, SIDC-shaped or not, is Not Found: shown read-only,
    // never repaired.
    if (code && !Capability.symbolCapable(code)) return <ReadOnlyNotice reason="not-found" />;
    // A code the tool draws but cannot edit (outside its catalog): shown read-only too.
    if (code && !Capability.symbolEditable(code)) return <ReadOnlyNotice reason="not-in-catalog" />;

    return <SymbolEditor defaultValue={defaultValue} onChange={handleSymbolChange} />;
}
