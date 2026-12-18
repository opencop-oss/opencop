// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHistoryStore } from "@opencop/ui";
import type { ReactElement, ReactNode } from "react";
import { render, screen, userEvent, waitFor, within } from "~/test";
import { isHistoryEntry, type HistoryEntry } from "../history";
import { SIDC } from "../sidc";
import { EditorShell } from "./EditorShell";
import { FavoritesList } from "./FavoritesList";
import { HistoryDropdowns } from "./HistoryDropdowns";
import { type MilStdEditor, MilStdEditorProvider } from "./MilStdEditorContext";
import { Preview } from "./Preview";
import { RecentsList } from "./RecentsList";
import { SidcProvider, useSidc } from "./SidcContext";

const UNIT = "11031000001211000000";
const ARMOR = "11031000001205000000";
const REFUSED = "11032500001402000000";

const LABELS: MilStdEditor["labels"] = {
    code: "Code",
    invalid: "Invalid",
    notFound: "Not found",
    favorite: {
        add: "Save favorite",
        remove: "Remove favorite",
        dialog: { title: "Save favorite", fieldLabel: "Label", submitLabel: "Save" },
    },
    recents: {
        search: "Search recents",
        empty: "No recents",
        noMatches: "No matches",
        addFavorite: "Add to favorites",
        removeFavorite: "Remove from favorites",
        dialog: { title: "Save favorite", fieldLabel: "Label", submitLabel: "Save" },
    },
    favorites: {
        search: "Search favorites",
        empty: "No favorites",
        noMatches: "No matches",
        remove: "Remove",
    },
    panel: { pin: "Pin", unpin: "Unpin", collapse: "Collapse", expand: "Expand" },
    history: { recent: "Recent", favorites: "Favorites" },
    preview: { enlarge: "Show a larger preview", title: "Preview" },
};

let useHistory = createHistoryStore<HistoryEntry>({
    name: "test.mil-std-core.history",
    keyOf: (entry) => entry.sidc,
    isItem: isHistoryEntry,
});

const onAutoHideChange = vi.fn();

/** The plugin's preview: none, unless a test draws one. */
let preview: (code: string) => string | null = () => null;

beforeEach(() => {
    localStorage.clear();
    onAutoHideChange.mockClear();
    preview = () => null;
    useHistory = createHistoryStore<HistoryEntry>({
        name: "test.mil-std-core.history",
        keyOf: (entry) => entry.sidc,
        isItem: isHistoryEntry,
    });
});

/** A plugin's kit: refuses one code, previews nothing, reads the test history. */
function Kit({ children }: { children: ReactNode }): ReactElement {
    const history = useHistory((s) => s);
    return (
        <MilStdEditorProvider
            value={{
                refuse: (code) => (code === REFUSED ? "not-found" : null),
                preview,
                history,
                autoHide: false,
                onAutoHideChange,
                labels: LABELS,
            }}
        >
            {children}
        </MilStdEditorProvider>
    );
}

function CurrentCode(): ReactElement {
    const { sidc, modifiers } = useSidc();
    return <output>{`${sidc.toString()} ${JSON.stringify(modifiers)}`}</output>;
}

function renderEditor(children: ReactNode, code = UNIT, modifiers: Record<string, string> = {}) {
    return render(
        <SidcProvider
            defaultValue={SIDC.fromString(code)}
            defaultModifiers={modifiers}
            fallback={() => new SIDC()}
        >
            <Kit>
                {children}
                <CurrentCode />
            </Kit>
        </SidcProvider>,
    );
}

describe("Preview", () => {
    it("opens the code's image larger in a dialog, and closes it", async () => {
        preview = (code) => `/preview/${code}.svg`;
        renderEditor(<Preview />, UNIT);

        await userEvent.click(screen.getByRole("button", { name: "Show a larger preview" }));
        const dialog = await screen.findByRole("dialog", { name: "Preview" });
        expect(within(dialog).getByRole("img", { name: UNIT })).toHaveAttribute(
            "src",
            `/preview/${UNIT}.svg`,
        );

        await userEvent.click(screen.getByRole("button", { name: "Done" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Preview" })).toBeNull());
    });

    it("saves the code being edited, with its modifiers and a name, and names its recent", async () => {
        useHistory.getState().addRecent({ sidc: UNIT, modifiers: {} });
        renderEditor(<Preview />, UNIT, { B_ECHELON: "16" });

        await userEvent.click(screen.getByRole("button", { name: "Save favorite" }));
        await userEvent.type(await screen.findByRole("textbox", { name: "Label" }), "Alpha");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));

        expect(useHistory.getState().favorites).toEqual([
            expect.objectContaining({ sidc: UNIT, modifiers: { B_ECHELON: "16" }, label: "Alpha" }),
        ]);
        expect(useHistory.getState().recents[0].label).toBe("Alpha");
    });

    it("offers the name of the code's recent when saving it as a favorite", async () => {
        useHistory.getState().addRecent({ sidc: UNIT, modifiers: {}, label: "Bravo" });
        renderEditor(<Preview />);

        await userEvent.click(screen.getByRole("button", { name: "Save favorite" }));

        expect(await screen.findByRole("textbox", { name: "Label" })).toHaveValue("Bravo");
    });

    it("removes the code being edited when it is a favorite", async () => {
        useHistory.getState().addFavorite({ sidc: UNIT, modifiers: {} });
        renderEditor(<Preview />);

        await userEvent.click(screen.getByRole("button", { name: "Remove favorite" }));

        expect(useHistory.getState().favorites).toEqual([]);
    });
});

describe("the history lists", () => {
    it("make a picked recent's code, with its modifiers, the code being edited", async () => {
        useHistory
            .getState()
            .addRecent({ sidc: ARMOR, modifiers: { B_ECHELON: "13" }, label: "Armor" });
        renderEditor(<RecentsList />);

        await userEvent.click(screen.getByRole("button", { name: "Armor" }));

        expect(screen.getByRole("status").textContent).toBe(`${ARMOR} {"B_ECHELON":"13"}`);
    });

    it("favorite a recent with a name, naming the recent too, and unfavorite it", async () => {
        useHistory.getState().addRecent({ sidc: UNIT, modifiers: { B_ECHELON: "16" } });
        renderEditor(<RecentsList />, ARMOR);

        await userEvent.hover(screen.getByRole("button", { name: "11031000" }));
        await userEvent.click(screen.getByRole("button", { name: /^Add to favorites: / }));
        await userEvent.type(await screen.findByRole("textbox", { name: "Label" }), "Alpha");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));

        expect(useHistory.getState().favorites).toEqual([
            expect.objectContaining({ sidc: UNIT, modifiers: { B_ECHELON: "16" }, label: "Alpha" }),
        ]);
        expect(useHistory.getState().recents[0].label).toBe("Alpha");

        await userEvent.hover(screen.getByRole("button", { name: "Alpha" }));
        await userEvent.click(screen.getByRole("button", { name: /^Remove from favorites: / }));

        expect(useHistory.getState().favorites).toEqual([]);
        expect(useHistory.getState().recents).toHaveLength(1);
    });

    it("remove a favorite from the favorites list", async () => {
        useHistory.getState().addFavorite({ sidc: UNIT, modifiers: {}, label: "Unit" });
        renderEditor(<FavoritesList />, ARMOR);
        expect(useHistory.getState().favorites[0].id).not.toBe(UNIT);

        await userEvent.hover(screen.getByRole("button", { name: "Unit" }));
        await userEvent.click(screen.getByRole("button", { name: /^Remove: / }));

        expect(useHistory.getState().favorites).toEqual([]);
    });

    it("disable a saved code the plugin's tool refuses", () => {
        useHistory
            .getState()
            .addFavorite({ sidc: REFUSED, modifiers: {}, label: "Line of contact" });
        renderEditor(<FavoritesList />);

        expect(screen.getByRole("button", { name: "Line of contact" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    it("leave a saved code the plugin's tool accepts enabled", () => {
        useHistory.getState().addFavorite({ sidc: UNIT, modifiers: {}, label: "Unit" });
        renderEditor(<FavoritesList />);

        expect(screen.getByRole("button", { name: "Unit" })).not.toHaveAttribute("aria-disabled");
    });
});

const PLUGIN_EDITOR = "Plugin editor";

describe("EditorShell", () => {
    it("labels the panel controls and hands the pin to the plugin's preference", async () => {
        renderEditor(
            <EditorShell title={PLUGIN_EDITOR}>
                <p>{PLUGIN_EDITOR}</p>
            </EditorShell>,
        );

        expect(screen.getByRole("button", { name: "Collapse" })).toBeTruthy();
        await userEvent.click(screen.getByRole("button", { name: /^(Pin|Unpin)$/ }));

        expect(onAutoHideChange).toHaveBeenCalledWith(true);
    });
});

describe("HistoryDropdowns", () => {
    it("open the recents and favorites, and close once a code is picked", async () => {
        useHistory.getState().addRecent({ sidc: ARMOR, modifiers: {}, label: "Armor" });
        useHistory.getState().addFavorite({ sidc: UNIT, modifiers: {}, label: "Unit" });
        renderEditor(<HistoryDropdowns />);

        await userEvent.click(screen.getByRole("button", { name: "Recent" }));
        await userEvent.click(await screen.findByRole("button", { name: "Armor" }));
        expect(screen.getByRole("status").textContent).toBe(`${ARMOR} {}`);
        await waitFor(() =>
            expect(screen.queryByRole("dialog", { name: "Recent" })).not.toBeInTheDocument(),
        );

        await userEvent.click(screen.getByRole("button", { name: "Favorites" }));
        await userEvent.click(await screen.findByRole("button", { name: "Unit" }));
        expect(screen.getByRole("status").textContent).toBe(`${UNIT} {}`);
    });
});
