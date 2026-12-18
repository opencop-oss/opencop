// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "~/test";
import { HistoryTile } from "./HistoryTile";

const TILE = "Infantry";
const PICKED = "Picked";
const OTHER = "Other";

describe("HistoryTile", () => {
    it("picks its item on click", async () => {
        const onPick = vi.fn();
        render(<HistoryTile label={TILE} onPick={onPick} />);

        await userEvent.click(screen.getByRole("button", { name: TILE }));

        expect(onPick).toHaveBeenCalledOnce();
    });

    it("says whether it is the selected item, not by colour alone", () => {
        render(
            <>
                <HistoryTile label={PICKED} selected onPick={vi.fn()} />
                <HistoryTile label={OTHER} onPick={vi.fn()} />
            </>,
        );

        expect(screen.getByRole("button", { name: PICKED })).toHaveAttribute(
            "aria-current",
            "true",
        );
        expect(screen.getByRole("button", { name: OTHER })).not.toHaveAttribute("aria-current");
    });

    it("names its action for its item", () => {
        render(
            <HistoryTile
                label={TILE}
                onPick={vi.fn()}
                action={{
                    kind: "favorite",
                    favorited: true,
                    label: "Unfavorite",
                    onClick: vi.fn(),
                }}
            />,
        );

        expect(screen.getByRole("button", { name: `Unfavorite: ${TILE}` })).not.toBeNull();
    });

    it("does not pick when disabled, but its action still works", async () => {
        const onPick = vi.fn();
        const onClick = vi.fn();
        render(
            <HistoryTile
                label={TILE}
                disabled
                onPick={onPick}
                action={{ kind: "favorite", favorited: true, label: "Unfavorite", onClick }}
            />,
        );

        await userEvent.click(screen.getByRole("button", { name: TILE }));
        await userEvent.click(screen.getByRole("button", { name: /^Unfavorite: / }));

        expect(onPick).not.toHaveBeenCalled();
        expect(onClick).toHaveBeenCalledOnce();
    });

    it("hides the remove action until the tile is hovered", async () => {
        render(
            <HistoryTile
                label={TILE}
                onPick={vi.fn()}
                action={{ kind: "remove", label: "Remove", onClick: vi.fn() }}
            />,
        );
        expect(screen.queryByRole("button", { name: /^Remove: / })).toBeNull();

        await userEvent.hover(screen.getByRole("button", { name: TILE }));

        expect(screen.getByRole("button", { name: /^Remove: / })).not.toBeNull();
    });

    it("lets the keyboard reach the action: focusing the tile reveals it, and Tab moves to it", async () => {
        const onClick = vi.fn();
        render(
            <HistoryTile
                label={TILE}
                onPick={vi.fn()}
                action={{ kind: "remove", label: "Remove", onClick }}
            />,
        );

        await userEvent.tab();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: TILE }));
        await userEvent.tab();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Remove: / }));
        await userEvent.keyboard("{Enter}");

        expect(onClick).toHaveBeenCalledOnce();
    });

    it("keeps a favorited tile's action shown without hover", () => {
        render(
            <HistoryTile
                label={TILE}
                onPick={vi.fn()}
                action={{
                    kind: "favorite",
                    favorited: true,
                    label: "Unfavorite",
                    onClick: vi.fn(),
                }}
            />,
        );

        expect(screen.getByRole("button", { name: /^Unfavorite: / })).not.toBeNull();
    });
});
