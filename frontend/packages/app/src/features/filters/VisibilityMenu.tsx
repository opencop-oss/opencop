// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { ActionsMenu } from "@opencop/ui";
import { useTranslation } from "react-i18next";

export type VisibilityMenuProps = {
    allVisible: boolean;
    anyVisible: boolean;
    anySyncing: boolean;
    anyTextVisible: boolean;
    anyTextHidden: boolean;
    showAll: () => void;
    hideAll: () => void;
    showAllText: () => void;
    hideAllText: () => void;
    /**
     * The Object Groups of the listed sources. Absent when the feature is off, which leaves the
     * menu without its items.
     */
    objectGroups?: {
        anyVisible: boolean;
        anyHidden: boolean;
        showAll: () => void;
        hideAll: () => void;
    };
};

export function VisibilityMenu(props: VisibilityMenuProps) {
    const { t } = useTranslation();
    return (
        <ActionsMenu
            label={t("filters.visibilityOptions")}
            items={[
                {
                    value: "show-all",
                    label: t("mapSettings.showAll"),
                    disabled: props.anySyncing || props.allVisible,
                    onSelect: props.showAll,
                },
                {
                    value: "hide-all",
                    label: t("mapSettings.hideAll"),
                    disabled: props.anySyncing || !props.anyVisible,
                    onSelect: props.hideAll,
                },
                {
                    value: "show-all-text",
                    label: t("filters.showAllText"),
                    disabled: !props.anyTextHidden,
                    onSelect: props.showAllText,
                },
                {
                    value: "hide-all-text",
                    label: t("filters.hideAllText"),
                    disabled: !props.anyTextVisible,
                    onSelect: props.hideAllText,
                },
                props.objectGroups && {
                    value: "show-all-object-groups",
                    label: t("filters.showAllObjectGroups"),
                    disabled: !props.objectGroups.anyHidden,
                    onSelect: props.objectGroups.showAll,
                },
                props.objectGroups && {
                    value: "hide-all-object-groups",
                    label: t("filters.hideAllObjectGroups"),
                    disabled: !props.objectGroups.anyVisible,
                    onSelect: props.objectGroups.hideAll,
                },
            ]}
        />
    );
}
