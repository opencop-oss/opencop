// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { TbAlertTriangle } from "react-icons/tb";
import type { ReactElement } from "react";
import { ContributionBoundary } from "~/features/contributions/ContributionBoundary";
import { toolbarItemOrigin } from "@opencop/contributions/containment";
import type { ToolbarItemEntry } from "@opencop/contributions/host";

/**
 * A toolbar item's icon, contained.
 *
 * The icon is a contributed component — it may call hooks — but it renders inside
 * the toolbar's own row, where a throw unwinds past every other item. One bad icon
 * must not empty the toolbar.
 *
 * The fallback is a visible warning glyph rather than nothing: the button keeps
 * its `aria-label` either way, so an empty one would be a target with no
 * indication anything is wrong. A glyph swap is invisible to a screen reader
 * though, so the caller is told through `onFallback` and adds the non-visual
 * half — see `ToolbarItemButton`. The glyph itself is `aria-hidden`: it is
 * decorative once the state is announced, and the button's name must stay the
 * item's name so the control does not rename itself under the operator.
 */
export function ToolbarItemIcon({
    entry,
    onFallback,
}: {
    entry: ToolbarItemEntry;
    onFallback?: () => void;
}): ReactElement {
    return (
        <ContributionBoundary
            origin={toolbarItemOrigin(entry, entry.item.id)}
            fallback={<TbAlertTriangle aria-hidden />}
            onFallback={onFallback}
        >
            <entry.item.icon />
        </ContributionBoundary>
    );
}
