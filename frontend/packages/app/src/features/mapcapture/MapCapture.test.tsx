// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { render, screen, server, http, HttpResponse, API_BASE, userEvent, within } from "~/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useMapCaptureOrderStore } from "./mapcapture-order.store";
import { MapCapture } from "./MapCapture";
import type { MapCaptureResponse } from "@opencop/api";
import { useMapManager } from "../map/MapManagerContext";
import { useCoordFormat } from "~/features/coordinates/CoordFormatContext";

const CAPTURES_URL = `${API_BASE}/me/map/captures`;

// Remove dnd-kit pointer sensors — happy-dom has no pointer event stack
vi.mock("@dnd-kit/core", () => ({
    DndContext: ({ children }: { children?: ReactNode }) => <>{children}</>,
    closestCenter: undefined,
    PointerSensor: class {},
    KeyboardSensor: class {},
    useSensor: vi.fn(),
    useSensors: vi.fn(() => []),
}));

vi.mock("@dnd-kit/sortable", () => ({
    SortableContext: ({ children }: { children?: ReactNode }) => <>{children}</>,
    arrayMove: (arr: unknown[], from: number, to: number) => {
        const next = [...arr];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
    },
    sortableKeyboardCoordinates: undefined,
    verticalListSortingStrategy: undefined,
}));

// Replace SortableCaptureEntry with a stub that keeps the entry testable by id
vi.mock("./SortableCaptureEntry", () => ({
    SortableCaptureEntry: ({
        children,
        id,
    }: {
        children?: ReactNode | ((handle: ReactNode) => ReactNode);
        id?: string;
    }) => (
        <div data-testid={`capture-entry-${id}`}>
            {typeof children === "function" ? children(null) : children}
        </div>
    ),
}));

// MapManagerProvider is not in the test harness (WebGL dependency)
vi.mock("../map/MapManagerContext", () => ({
    useMapManager: vi.fn(),
}));

// CoordFormatProvider wraps MapView, not the test harness
vi.mock("~/features/coordinates/CoordFormatContext", () => ({
    useCoordFormat: vi.fn(),
}));

const { mockShowToast } = vi.hoisted(() => ({ mockShowToast: vi.fn() }));

// DropNotificationProvider is not in the test harness
vi.mock("~/features/notifications/use-toast.hook", () => ({
    useToast: vi.fn(() => ({ showToast: mockShowToast })),
}));

function makeCapture(id: string, name: string): MapCaptureResponse {
    return {
        id,
        name,
        mapView: { latitude: 38.8977, longitude: -77.0365, zoom: 5, bearing: 0, pitch: 0 },
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
    };
}

const alpha = makeCapture("alpha-id", "Alpha");
const bravo = makeCapture("bravo-id", "Bravo");
const charlie = makeCapture("charlie-id", "Charlie");

function stubCaptures(captures: MapCaptureResponse[]) {
    server.use(http.get(CAPTURES_URL, () => HttpResponse.json(captures)));
}

function captureOrder() {
    return screen
        .getAllByTestId(/^capture-entry-/)
        .map((el) => el.getAttribute("data-testid")?.replace("capture-entry-", ""));
}

beforeEach(() => {
    useMapCaptureOrderStore.setState({ order: [] });
    vi.mocked(useMapManager).mockReturnValue({
        onMap: vi.fn(() => ({ unsub: vi.fn() })),
    } as unknown as ReturnType<typeof useMapManager>);
    vi.mocked(useCoordFormat).mockReturnValue({ format: "DD", setFormat: vi.fn() });
    stubCaptures([]);
    mockShowToast.mockReset();
});

describe("MapCapture ordering", () => {
    it("renders captures in server order by default", async () => {
        stubCaptures([alpha, bravo, charlie]);
        render(<MapCapture />);

        await screen.findByTestId("capture-entry-alpha-id");
        expect(captureOrder()).toEqual(["alpha-id", "bravo-id", "charlie-id"]);
    });

    it("renders captures in the saved store order", async () => {
        useMapCaptureOrderStore.setState({ order: ["charlie-id", "alpha-id", "bravo-id"] });
        stubCaptures([alpha, bravo, charlie]);
        render(<MapCapture />);

        await screen.findByTestId("capture-entry-charlie-id");
        expect(captureOrder()).toEqual(["charlie-id", "alpha-id", "bravo-id"]);
    });

    it("a capture absent from the saved order appears after the arranged ones", async () => {
        // Charlie is a new capture not yet in the persisted order
        useMapCaptureOrderStore.setState({ order: ["bravo-id", "alpha-id"] });
        stubCaptures([alpha, bravo, charlie]);
        render(<MapCapture />);

        await screen.findByTestId("capture-entry-charlie-id");
        expect(captureOrder()).toEqual(["bravo-id", "alpha-id", "charlie-id"]);
    });

    it("a capture deleted server-side no longer appears in the panel", async () => {
        // Seed the order with a capture that the server no longer returns
        useMapCaptureOrderStore.setState({ order: ["alpha-id", "bravo-id"] });
        stubCaptures([alpha]); // bravo has been deleted
        render(<MapCapture />);

        await screen.findByTestId("capture-entry-alpha-id");
        expect(screen.queryByTestId("capture-entry-bravo-id")).toBeNull();
    });
});

describe("MapCapture rows", () => {
    it("shows the name with its lat/lon to two decimals on one line", async () => {
        stubCaptures([alpha]);
        render(<MapCapture />);

        const row = await screen.findByRole("group", { name: "Alpha" });
        expect(within(row).getByText("38.90, -77.04")).toBeVisible();
        expect(within(row).queryByRole("checkbox")).toBeNull();
    });

    it("copies the coordinates from the row", async () => {
        const user = userEvent.setup();
        const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
        stubCaptures([alpha]);
        render(<MapCapture />);

        await user.click(await screen.findByRole("button", { name: "Copy coordinates of Alpha" }));

        expect(writeText).toHaveBeenCalledOnce();
        expect(writeText.mock.calls[0][0]).toMatch(/38\.89.*-77\.03/);
        expect(await screen.findByText("Copied")).toBeInTheDocument();
    });

    it("removes a capture through the confirmation", async () => {
        const user = userEvent.setup();
        let deleted: string | undefined;
        server.use(
            http.delete(`${CAPTURES_URL}/:id`, ({ params }) => {
                deleted = String(params.id);
                return new HttpResponse(null, { status: 204 });
            }),
        );
        stubCaptures([alpha]);
        render(<MapCapture />);

        await user.click(await screen.findByRole("button", { name: "Remove Alpha" }));
        const dialog = await screen.findByRole("alertdialog");
        await user.click(within(dialog).getByRole("button", { name: /delete/i }));

        await vi.waitFor(() => expect(deleted).toBe("alpha-id"));
    });
});

describe("MapCapture search", () => {
    it("filters captures by name", async () => {
        const user = userEvent.setup();
        stubCaptures([alpha, bravo, charlie]);
        render(<MapCapture />);

        await screen.findByTestId("capture-entry-alpha-id");
        await user.type(screen.getByRole("searchbox", { name: "Search map captures" }), "rav");

        expect(captureOrder()).toEqual(["bravo-id"]);
        expect(screen.getByRole("button", { name: "New capture" })).toBeVisible();
    });
});

describe("MapCapture new capture form", () => {
    it("opens inline, focuses the name and disables New capture", async () => {
        const user = userEvent.setup();
        render(<MapCapture />);

        const newCapture = await screen.findByRole("button", { name: "New capture" });
        await user.click(newCapture);

        const name = await screen.findByRole("textbox", { name: "Capture name" });
        expect(name).toHaveFocus();
        expect(newCapture).toHaveAttribute("aria-disabled", "true");
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("validates the name before saving", async () => {
        const user = userEvent.setup();
        let posted = false;
        server.use(
            http.post(CAPTURES_URL, () => {
                posted = true;
                return HttpResponse.json(makeCapture("new-id", "Ab"));
            }),
        );
        stubCaptures([alpha]);
        render(<MapCapture />);

        await user.click(await screen.findByRole("button", { name: "New capture" }));
        await user.type(await screen.findByRole("textbox", { name: "Capture name" }), "Ab");
        await user.click(screen.getByRole("button", { name: "Create" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "Name must be at least 3 characters",
        );

        const name = screen.getByRole("textbox", { name: "Capture name" });
        await user.clear(name);
        await user.type(name, "Alpha");
        await user.click(screen.getByRole("button", { name: "Create" }));
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "A capture with this name already exists",
        );
        expect(posted).toBe(false);
    });

    it("saves a capture, closes the form and lists the new capture", async () => {
        const user = userEvent.setup();
        let body: unknown;
        const created = makeCapture("delta-id", "Delta");
        let captures = [alpha];
        server.use(
            http.get(CAPTURES_URL, () => HttpResponse.json(captures)),
            http.post(CAPTURES_URL, async ({ request }) => {
                body = await request.json();
                captures = [alpha, created];
                return HttpResponse.json(created, { status: 201 });
            }),
        );
        render(<MapCapture />);

        const newCapture = await screen.findByRole("button", { name: "New capture" });
        await user.click(newCapture);
        await user.type(await screen.findByRole("textbox", { name: "Capture name" }), "Delta");
        await user.keyboard("{Enter}");

        expect(await screen.findByTestId("capture-entry-delta-id")).toBeInTheDocument();
        expect(body).toMatchObject({ name: "Delta" });
        await vi.waitFor(() =>
            expect(screen.queryByRole("textbox", { name: "Capture name" })).toBeNull(),
        );
        expect(newCapture).not.toHaveAttribute("aria-disabled", "true");
        expect(newCapture).toHaveFocus();
    });

    it("keeps the form open and shows the error when the save fails", async () => {
        const user = userEvent.setup();
        server.use(
            http.post(CAPTURES_URL, () => HttpResponse.json({ message: "boom" }, { status: 500 })),
        );
        render(<MapCapture />);

        await user.click(await screen.findByRole("button", { name: "New capture" }));
        await user.type(await screen.findByRole("textbox", { name: "Capture name" }), "Delta");
        await user.click(screen.getByRole("button", { name: "Create" }));

        expect(await screen.findByRole("alert")).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Capture name" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "New capture" })).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    it("Cancel closes the form and returns focus to the re-enabled button", async () => {
        const user = userEvent.setup();
        render(<MapCapture />);

        const newCapture = await screen.findByRole("button", { name: "New capture" });
        await user.click(newCapture);
        await screen.findByRole("textbox", { name: "Capture name" });
        await user.click(screen.getByRole("button", { name: "Cancel" }));

        await vi.waitFor(() =>
            expect(screen.queryByRole("textbox", { name: "Capture name" })).toBeNull(),
        );
        expect(newCapture).not.toHaveAttribute("aria-disabled", "true");
        expect(newCapture).toHaveFocus();
    });
});
