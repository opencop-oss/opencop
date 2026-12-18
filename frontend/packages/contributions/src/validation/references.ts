// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { problemCollector, type Problem } from "./problem.ts";
import { OWNER_SEPARATOR, RESERVED_STORE_IDS } from "./scoped-ids.ts";

/** The part of one owner's set its own references point into, and what points. */
export interface OwnSet {
    readonly tools?: readonly {
        readonly id: string;
        readonly produces?: { readonly store: string };
    }[];
    readonly toolbarItems?: readonly { readonly id: string; readonly toolId: string }[];
    readonly pipelines?: readonly { readonly id: string }[];
    readonly pickResponses?: readonly { readonly id: string }[];
    readonly panels?: readonly { readonly id: string; readonly toolId?: string }[];
}

/** Whether the owner already holds its own item of `kind` under the short `id`. */
export type HeldLookup = (kind: "tools" | "pipelines", id: string) => boolean;

/** A short id: one that names the registering owner's own item, not another owner's. */
const isOwn = (reference: unknown): reference is string =>
    typeof reference === "string" && reference.length > 0 && !reference.includes(OWNER_SEPARATOR);

/**
 * What one owner's set names among its own contributions resolves within the set, or among
 * what the owner already holds (`held`, by kind and short id: what a gate's set may name
 * from its owner's install). Checked when the owner's install, or a gate's turn on, ends, so
 * the order an owner registers in does not matter. A reference to another owner's item
 * (`<owner>:<id>`) is checked when it is used, since that owner may load later.
 */
export function validateOwnReferences(set: OwnSet, held: HeldLookup = () => false): Problem[] {
    const tools = new Set((set.tools ?? []).map(({ id }) => id));
    const pipelines = new Set((set.pipelines ?? []).map(({ id }) => id));
    const hasTool = (id: string) => tools.has(id) || held("tools", id);
    const hasPipeline = (id: string) => pipelines.has(id) || held("pipelines", id);

    const items = problemCollector("toolbarItems");
    for (const item of set.toolbarItems ?? [])
        if (isOwn(item?.toolId) && !hasTool(item.toolId))
            items.report(
                "toolbarItems.tool-unregistered",
                `toolbarItem "${item.id}" starts "${item.toolId}", which its owner does not register`,
                item.id,
            );

    const products = problemCollector("tools");
    for (const tool of set.tools ?? []) {
        const store = tool?.produces?.store;
        if (isOwn(store) && !RESERVED_STORE_IDS.has(store) && !hasPipeline(store))
            products.report(
                "tools.store-unregistered",
                `tool "${tool.id}" produces into "${store}", a pipeline its owner does not register`,
                tool.id,
            );
    }
    const responses = problemCollector("pickResponses");
    for (const response of set.pickResponses ?? [])
        if (
            isOwn(response?.id) &&
            !RESERVED_STORE_IDS.has(response.id) &&
            !hasPipeline(response.id)
        )
            responses.report(
                "pickResponses.store-unregistered",
                `pickResponse "${response.id}" answers for a pipeline its owner does not register`,
                response.id,
            );

    const panels = problemCollector("panels");
    for (const panel of set.panels ?? [])
        if (isOwn(panel?.toolId) && !hasTool(panel.toolId))
            panels.report(
                "panels.tool-unregistered",
                `panel "${panel.id}" holds the controls of "${panel.toolId}", which its owner does not register`,
                panel.id,
            );
    return [...items.problems, ...products.problems, ...responses.problems, ...panels.problems];
}
