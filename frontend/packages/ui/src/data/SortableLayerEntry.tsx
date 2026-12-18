// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Box } from "@chakra-ui/react";
import { LuGripVertical } from "react-icons/lu";
import type { ReactNode } from "react";

export interface SortableLayerEntryProps {
    id: string;
    /** Accessible name of the drag handle, e.g. "Drag OpenStreetMap to reorder". */
    dragAriaLabel: string;
    /**
     * The row, given its drag handle to pass as `PanelCard`'s `handle`, which places it alone at
     * the row's right edge after a divider.
     */
    children: (handle: ReactNode) => ReactNode;
}

/**
 * A reorderable row in a `SortableLayerList`. The handle is always visible; it is a focusable
 * dnd-kit button, so Space picks the row up and the arrow keys move it.
 */
export function SortableLayerEntry({ id, dragAriaLabel, children }: SortableLayerEntryProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id,
    });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.1 : 1,
    };

    const handle = (
        <Box
            {...attributes}
            {...listeners}
            aria-label={dragAriaLabel}
            display="inline-flex"
            alignItems="center"
            justifyContent="center"
            h="6"
            w="5"
            flexShrink={0}
            borderRadius="xs"
            cursor={isDragging ? "grabbing" : "grab"}
            color="fg.muted"
            touchAction="none"
            _hover={{ color: "fg" }}
            _focusVisible={{ outline: "1px solid", outlineColor: "active" }}
        >
            <LuGripVertical size={14} />
        </Box>
    );

    return (
        <Box ref={setNodeRef} style={style} w="full">
            {children(handle)}
        </Box>
    );
}
