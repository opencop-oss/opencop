// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "~/test";
import { FavoriteToggle, type FavoriteToggleLabels } from "./FavoriteToggle";

const LABELS: FavoriteToggleLabels = {
    add: "Save favorite",
    remove: "Remove favorite",
    dialog: { title: "Save favorite", fieldLabel: "Label", submitLabel: "Save" },
};

describe("FavoriteToggle", () => {
    it("asks for a label, filled with the initial label, then adds the favorite", async () => {
        const onAdd = vi.fn();
        render(
            <FavoriteToggle
                favorited={false}
                initialLabel="Alpha"
                onAdd={onAdd}
                onRemove={vi.fn()}
                labels={LABELS}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: "Save favorite" }));
        const field = await screen.findByRole("textbox", { name: "Label" });
        expect((field as HTMLInputElement).value).toBe("Alpha");

        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(onAdd).toHaveBeenCalledWith("Alpha");
    });

    it("removes a favorite without asking", async () => {
        const onRemove = vi.fn();
        render(<FavoriteToggle favorited onAdd={vi.fn()} onRemove={onRemove} labels={LABELS} />);

        await userEvent.click(screen.getByRole("button", { name: "Remove favorite" }));
        expect(onRemove).toHaveBeenCalled();
        expect(screen.queryByRole("textbox", { name: "Label" })).toBeNull();
    });
});
