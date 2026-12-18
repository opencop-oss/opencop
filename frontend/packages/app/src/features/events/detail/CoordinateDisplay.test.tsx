// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { formatCoord } from "@opencop/utils";
import { describe, expect, it } from "vitest";
import { render, screen, userEvent } from "~/test";
import { CoordFormatProvider } from "~/features/coordinates/CoordFormatContext";
import { CoordinateDisplay } from "./CoordinateDisplay";

const LAT = 38.8977;
const LNG = -77.0365;

function renderDisplay() {
    return render(
        <CoordFormatProvider>
            <CoordinateDisplay lat={LAT} lng={LNG} />
        </CoordFormatProvider>,
    );
}

/** The visible select trigger (a hidden native <select> also has role combobox). */
function formatTrigger() {
    return screen
        .getAllByRole("combobox", { name: "Coordinate Format" })
        .find((el) => el.tagName === "BUTTON") as HTMLElement;
}

describe("CoordinateDisplay", () => {
    it("places the copy button between the value and the format select", () => {
        renderDisplay();

        const value = screen.getByText(formatCoord(LAT, LNG, "DD"));
        const copy = screen.getByRole("button", { name: "Copy to clipboard" });
        const select = formatTrigger();

        expect(value.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(
            copy.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    });

    it("reformats the position when another format is chosen", async () => {
        const user = userEvent.setup();
        renderDisplay();

        await user.click(formatTrigger());
        await user.click(await screen.findByRole("option", { name: "MGRS" }));

        expect(screen.getByText(formatCoord(LAT, LNG, "MGRS"))).toBeInTheDocument();
    });
});
