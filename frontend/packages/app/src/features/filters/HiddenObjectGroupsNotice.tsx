// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Text, VisuallyHidden } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useHiddenObjectGroupCount } from "./use-hidden-object-group-count.hook";

/**
 * Tells a list that finds objects regardless of what the map shows that some Object Groups are
 * hidden on the map ("2 object groups hidden"), so a person who sees an object here and not on the
 * map knows why. The visible line is out of the layout when nothing is hidden; a live region that
 * stays in the accessibility tree mirrors it, so the change from none hidden is announced too.
 */
export function HiddenObjectGroupsNotice() {
    const { t } = useTranslation();
    const { count } = useHiddenObjectGroupCount();
    const message = count > 0 ? t("filters.objectGroupsHidden", { count }) : "";

    return (
        <>
            <VisuallyHidden role="status">{message}</VisuallyHidden>
            <Text fontSize="xs" color="fg.muted" px="1" flexShrink={0} _empty={{ display: "none" }}>
                {message}
            </Text>
        </>
    );
}
