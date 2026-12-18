// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DateTime } from "luxon";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "~/i18n/config";
import { OcThemeProvider } from "../theme/OcThemeProvider";
import { DateRangePicker, type DateRangePickerProps } from "./DateRangePicker";

const FROM = "2026-05-15T12:00:00.000Z";
const TO = "2026-05-16T12:00:00.000Z";

/** The picker as a caller holds it: controlled, its range in state, every change reported. */
function Harness({
    onChange,
    ...props
}: Partial<DateRangePickerProps> & { onChange: (from: string, to: string) => void }) {
    const [range, setRange] = useState({ from: FROM, to: TO });
    return (
        <DateRangePicker
            from={range.from}
            to={range.to}
            timezone="UTC"
            {...props}
            onChange={(from, to) => {
                setRange({ from, to });
                onChange(from, to);
            }}
        />
    );
}

function renderPicker(props: Partial<DateRangePickerProps> = {}) {
    const onChange = vi.fn();
    render(
        <I18nextProvider i18n={i18n}>
            <OcThemeProvider>
                <Harness onChange={onChange} {...props} />
            </OcThemeProvider>
        </I18nextProvider>,
    );
    return onChange;
}

function trigger(): HTMLInputElement {
    return screen.getByLabelText("Select date range") as HTMLInputElement;
}

async function openPopover() {
    fireEvent.click(trigger());
    // Zag/Ark's popover state machine updates async; wait for the
    // typeable inputs to mount inside Popover.Content.
    await screen.findByRole("textbox", { name: "Start" });
}

function field(name: "Start" | "End"): HTMLInputElement {
    return screen.getByRole("textbox", { name }) as HTMLInputElement;
}

function typeInto(input: HTMLInputElement, value: string) {
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
}

// Each test drives the Zag/Ark popover state machine (async open + findByRole
// polling), which can tip past the 5s default under parallel CI load.
vi.setConfig({ testTimeout: 15_000 });

describe("DateRangePicker", () => {
    beforeEach(async () => {
        await i18n.changeLanguage("en");
        // Only the clock is faked, so the popover's own timers still run.
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-05-20T10:00:00.000Z"));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows the range in the given timezone", () => {
        renderPicker({ timezone: "America/New_York" });
        expect(trigger().value).toBe("2026-05-15 08:00 -> 2026-05-16 08:00");
    });

    it("sets concrete times ending now from a quick select, and closes", async () => {
        const onChange = renderPicker();
        await openPopover();

        fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));

        expect(onChange).toHaveBeenCalledWith(
            "2026-05-13T10:00:00.000Z",
            "2026-05-20T10:00:00.000Z",
        );
        await waitFor(() => expect(screen.queryByRole("textbox", { name: "Start" })).toBeNull());
        expect(trigger().value).toBe("2026-05-13 10:00 -> 2026-05-20 10:00");
    });

    it("applies a custom start as it changes, keeping the end", async () => {
        const onChange = renderPicker();
        await openPopover();

        typeInto(field("Start"), "2026-05-14 09:30");

        const [from, to] = onChange.mock.calls.at(-1) ?? [];
        expect(DateTime.fromISO(from).toMillis()).toBe(Date.parse("2026-05-14T09:30:00.000Z"));
        expect(to).toBe(TO);
    });

    it("says a start after the end must come before it", async () => {
        const onChange = renderPicker();
        await openPopover();

        typeInto(field("Start"), "2026-05-17 12:00");

        expect(screen.getByText("Start must be before end time.")).toBeInTheDocument();
        expect(field("Start").getAttribute("aria-invalid")).toBe("true");
        expect(onChange).not.toHaveBeenCalled();
    });

    it("marks the trigger for a caller's rangeError, shown once under the field edited last", async () => {
        renderPicker({ rangeError: "Too long." });
        expect(trigger().getAttribute("aria-invalid")).toBe("true");
        await openPopover();
        // Nothing edited yet: no field carries it.
        expect(within(screen.getByRole("dialog")).queryByText("Too long.")).toBeNull();

        typeInto(field("End"), "2026-05-16 13:00");

        expect(within(screen.getByRole("dialog")).getAllByText("Too long.")).toHaveLength(1);
        expect(field("End").getAttribute("aria-invalid")).toBe("true");
        expect(field("Start").getAttribute("aria-invalid")).toBeNull();
    });

    it("shows a caller's rangeError under Start when Start was edited last", async () => {
        renderPicker({ rangeError: "Too long." });
        await openPopover();

        typeInto(field("Start"), "2026-05-10 09:00");

        expect(within(screen.getByRole("dialog")).getAllByText("Too long.")).toHaveLength(1);
        expect(field("Start").getAttribute("aria-invalid")).toBe("true");
        expect(field("End").getAttribute("aria-invalid")).toBeNull();
    });

    it("says an end before the start must come after it", async () => {
        const onChange = renderPicker();
        await openPopover();

        typeInto(field("End"), "2026-05-14 12:00");

        expect(screen.getByText("End time must be after start time.")).toBeInTheDocument();
        expect(field("End").getAttribute("aria-invalid")).toBe("true");
        expect(onChange).not.toHaveBeenCalled();
    });

    it("describes the closed trigger with the caller's rangeError", () => {
        renderPicker({ rangeError: "Too long." });
        expect(trigger()).toHaveAccessibleDescription("Too long.");
    });

    it("gives the trigger no description without a rangeError", () => {
        renderPicker();
        expect(trigger()).not.toHaveAttribute("aria-describedby");
    });

    it("accepts an end up to the time the popover was last opened", async () => {
        const onChange = renderPicker();
        vi.setSystemTime(new Date("2026-05-20T11:00:00.000Z"));
        await openPopover();

        typeInto(field("End"), "2026-05-20 10:30");

        expect(screen.queryByText(/later than the allowed range/)).toBeNull();
        expect(onChange).toHaveBeenLastCalledWith(FROM, expect.stringMatching(/^2026-05-20T10:30/));
    });

    it("reports a typed bound only once the other is set", async () => {
        const onChange = renderPicker({ from: null, to: null });
        expect(trigger().value).toBe("Select date range");
        await openPopover();

        typeInto(field("Start"), "2026-05-14 09:30");

        expect(onChange).not.toHaveBeenCalled();
    });
});
