// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton, type IconButtonProps } from "@chakra-ui/react";
import { FaTrashCan } from "react-icons/fa6";

export interface DeleteIconButtonProps extends Omit<
    IconButtonProps,
    "aria-label" | "children" | "size" | "variant"
> {
    /** Accessible name, e.g. "Delete capture". */
    label: string;
}

/** A row's trailing delete button: a 24px trash icon, coloured like the row's other icons. */
export function DeleteIconButton({ label, ...rest }: DeleteIconButtonProps) {
    return (
        <IconButton size="panelIcon" variant="toolbar" aria-label={label} {...rest}>
            <FaTrashCan size={12} />
        </IconButton>
    );
}
