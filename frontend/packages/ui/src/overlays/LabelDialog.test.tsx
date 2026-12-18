// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "~/test";
import { LabelDialog } from "./LabelDialog";

const TITLE = "Name this favorite";
const FIELD = "Label";

describe("LabelDialog", () => {
    it("puts focus in the text field when it opens, so the operator can type at once", async () => {
        render(
            <LabelDialog
                open
                onClose={vi.fn()}
                onSubmit={vi.fn()}
                label=""
                onLabelChange={vi.fn()}
                title={TITLE}
                fieldLabel={FIELD}
            />,
        );

        const field = await screen.findByRole("textbox", { name: FIELD });
        await waitFor(() => expect(document.activeElement).toBe(field));
    });
});
