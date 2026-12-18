// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen } from "~/test";
import { describe, expect, it } from "vitest";
import { TbPointFilled } from "react-icons/tb";
import type { ToolbarItemContribution } from "@opencop/contributions";
import type { ToolbarItemEntry } from "@opencop/contributions/host";
import { nativeOwner } from "@opencop/contributions/containment";
import { ToolbarItemIcon } from "./ToolbarItemIcon";

/**
 * A toolbar item's icon is a contributed component like a tool's editor, free to call hooks, but
 * it renders inside the toolbar's own row, where a throw unwinds past every other
 * tool. One bad icon must not empty the toolbar.
 */

const entry = (over: Partial<ToolbarItemContribution> = {}): ToolbarItemEntry => ({
    ...nativeOwner("opencop.fixture"),
    item: { id: "someTool", toolId: "someTool", label: "Some Tool", icon: TbPointFilled, ...over },
});

const SIBLING = "host-sibling";

function Boom(): never {
    throw new Error("icon exploded");
}

describe("ToolbarItemIcon", () => {
    it("renders the contributed icon", () => {
        const { container } = render(<ToolbarItemIcon entry={entry()} />);
        expect(container.querySelector("svg")).toBeInTheDocument();
    });

    it("contains a throwing icon and still renders something visible", () => {
        // A fallback glyph rather than nothing: the button keeps its aria-label
        // either way, so an empty one would be a target with no indication
        // anything is wrong.
        const { container } = render(
            <div>
                <span>{SIBLING}</span>
                <ToolbarItemIcon entry={entry({ icon: Boom })} />
            </div>,
        );

        expect(screen.getByText(SIBLING)).toBeInTheDocument();
        expect(container.querySelector("svg")).toBeInTheDocument();
    });
});
