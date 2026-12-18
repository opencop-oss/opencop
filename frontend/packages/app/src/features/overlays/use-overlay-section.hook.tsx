// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { chakra } from "@chakra-ui/react";
import { ActiveDot, type PanelSection } from "@opencop/ui";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { usePanelSectionOpen } from "~/features/mapbar/panel-sections.store";

interface OverlaySectionOptions {
    id: string;
    title: string;
    /** Adds a search under the header filtering the section's rows. */
    searchPlaceholder?: string;
    /** Something in the section is drawn on the map; marks the header so a collapsed section shows it. */
    active: boolean;
    /** A short muted note in the header, e.g. why the section's layers are not drawn. */
    notice?: string;
    /** The section body, given the section's current search term. */
    render: (search: string) => ReactNode;
}

/** An Overlays tab section: persisted open state and, optionally, a search filtering its own rows. */
export function useOverlaySection({
    id,
    title,
    searchPlaceholder,
    active,
    notice,
    render,
}: OverlaySectionOptions): PanelSection {
    const { t } = useTranslation();
    const [search, setSearch] = useState("");
    const [open, setOpen] = usePanelSectionOpen("overlays", id);

    return {
        id,
        title,
        // In the header, so it costs no height and shows while the section is collapsed.
        meta: notice ? (
            <chakra.span textTransform="none" fontWeight="normal" truncate>
                {notice}
            </chakra.span>
        ) : active ? (
            <ActiveDot label={t("common:on")} />
        ) : undefined,
        open,
        onOpenChange: setOpen,
        search: searchPlaceholder
            ? { value: search, onChange: setSearch, placeholder: searchPlaceholder }
            : undefined,
        children: render(search),
    };
}
