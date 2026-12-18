// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { IconButton } from "@chakra-ui/react";
import { useState } from "react";
import { FaStar } from "react-icons/fa6";
import { LuStar } from "react-icons/lu";
import { LabelDialog, type LabelDialogText } from "../overlays/LabelDialog";
import { OcTooltip } from "../overlays/OcTooltip";

export interface FavoriteToggleLabels {
    /** The button's name while the item is not a favorite. */
    add: string;
    /** The button's name while the item is a favorite. */
    remove: string;
    /** The dialog that asks for the favorite's optional label. */
    dialog: LabelDialogText;
}

export interface FavoriteToggleProps {
    favorited: boolean;
    /** The dialog's starting text when the operator adds the item. */
    initialLabel?: string;
    /** Called with the label the operator typed, or `undefined` when they left it blank. */
    onAdd: (label: string | undefined) => void;
    onRemove: () => void;
    labels: FavoriteToggleLabels;
}

/**
 * A star button that makes the current item a favorite or stops it being one. Adding first
 * asks for an optional label.
 */
export function FavoriteToggle({
    favorited,
    initialLabel = "",
    onAdd,
    onRemove,
    labels,
}: FavoriteToggleProps) {
    const [open, setOpen] = useState(false);
    const [label, setLabel] = useState("");
    const name = favorited ? labels.remove : labels.add;

    const close = () => {
        setOpen(false);
        setLabel("");
    };

    return (
        <>
            <OcTooltip content={name}>
                <IconButton
                    aria-label={name}
                    variant="toolbar"
                    size="panelIcon"
                    onClick={() => {
                        if (favorited) {
                            onRemove();
                        } else {
                            setLabel(initialLabel);
                            setOpen(true);
                        }
                    }}
                >
                    {favorited ? <FaStar /> : <LuStar />}
                </IconButton>
            </OcTooltip>
            <LabelDialog
                {...labels.dialog}
                open={open}
                onClose={close}
                onSubmit={(typed) => {
                    onAdd(typed || undefined);
                    close();
                }}
                label={label}
                onLabelChange={setLabel}
            />
        </>
    );
}
