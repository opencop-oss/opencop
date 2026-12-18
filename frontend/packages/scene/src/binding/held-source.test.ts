// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { heldSource } from "./held-source";

type Thing = { readonly key: string; readonly n: number };

function watched() {
    const source = heldSource<Thing>("things");
    const events: [string, Thing[]][] = [];
    for (const event of ["add", "update", "remove"] as const)
        source.on(event, (objects) => events.push([event, objects]));
    return { source, events };
}

describe("heldSource", () => {
    it("adds a first object, updates one still held, and removes one dropped", () => {
        const { source, events } = watched();
        const first = { key: "a", n: 1 };
        const second = { key: "a", n: 2 };

        source.set(first);
        source.set(second);
        source.set(null);

        expect(events).toEqual([
            ["add", [first]],
            ["update", [second]],
            ["remove", [second]],
        ]);
        expect([...source.getAll()]).toEqual([]);
    });

    it("announces the same object again as updated: its owner may have changed it in place", () => {
        const { source, events } = watched();
        const thing = { key: "a", n: 1 };

        source.set(thing);
        source.set(thing);

        expect(events.map(([event]) => event)).toEqual(["add", "update"]);
        expect([...source.getAll()]).toEqual([thing]);
    });

    it("announces nothing for nothing held, and refs carry its type", () => {
        const { source, events } = watched();

        source.set(null);

        expect(events).toEqual([]);
        expect(source.ref({ key: "a", n: 1 })).toEqual({ type: "things", key: "a" });
    });
});
