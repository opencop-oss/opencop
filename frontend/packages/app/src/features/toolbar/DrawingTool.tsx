// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { HStack } from "@chakra-ui/react";
import type { ReactElement } from "react";
import { Element } from "@opencop/elements";
import { producedElementType } from "@opencop/tools";
import { useAppHost } from "~/features/contributions/HostContext";
import { useElementTypeEntries } from "~/features/contributions/element-type-registry";
import { Divider } from "@opencop/ui";
import { useHistoricalMode } from "~/features/historical/data-plane/historical.store";
import { ToolInput } from "./ToolInput";
import { DrawActions } from "./DrawActions";
import { ToolPicker } from "./ToolPicker";
import { sessionDraft, useInteraction } from "~/features/map/interaction-runtime/session/selectors";

/**
 * The toolbar's tool area: the Interact cluster, the draw strip, and — while a session draws
 * or edits an element whose type declares style inputs — the formatting bar for that type.
 * The bar is hidden in historical mode, where drawing writes nothing, and for a type that
 * declares no inputs (a type with its own editor, for example).
 */
export function DrawingTool(): ReactElement {
    const session = useInteraction((s) => s.session);
    const isHistorical = useHistoricalMode() === "historical";
    const { tools } = useAppHost().registries;
    const elementTypes = useElementTypeEntries();

    // The element type being drawn or edited, by the rule the session's style seeding uses: the
    // draft's when it is an element, else the element type the tool produces. A draft that is
    // not an element names a kind of its tool's, never an element type.
    const draft = session.kind === "idle" ? undefined : sessionDraft(session);
    const type =
        draft instanceof Element
            ? draft.type
            : session.kind === "idle" || session.descriptorId === null
              ? undefined
              : producedElementType(tools.get(session.descriptorId)?.produces);
    const style =
        elementTypes.find((entry) => entry.registration.type === type)?.registration.style ?? [];
    const showFormattingBar = !isHistorical && style.length > 0;

    return (
        <HStack gap="0" flex="1" minW="0">
            <DrawActions />
            <ToolPicker />
            {showFormattingBar && type !== undefined ? (
                <>
                    <Divider orientation="vertical" borderWidth="1px" height="1.5em" />
                    <HStack gap="0">
                        {style.map((spec) => (
                            <ToolInput key={type + spec.label} spec={spec} elementType={type} />
                        ))}
                    </HStack>
                </>
            ) : null}
        </HStack>
    );
}
