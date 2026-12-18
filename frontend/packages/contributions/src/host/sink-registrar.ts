// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import type { ElementMapper } from "../element-mapper.ts";
import type { ContributionContext } from "../contribution-context.ts";
import { isRegisterMethod, type CommitTarget } from "../validation/index.ts";
import type { PluginRegistrar } from "./PluginManager.ts";

/** One register method as a sink: the plugin's id, then the method's own arguments. */
export type RegistrationSinks = {
    readonly [M in Exclude<keyof CommitTarget, "registerElementMapper">]?: CommitTarget[M] extends (
        ...args: infer A
    ) => infer R
        ? (pluginId: string, ...args: A) => R
        : never;
} & {
    /** A mapper arrives at its base type: the host hands it only elements of its own type. */
    readonly registerElementMapper?: (pluginId: string, mapper: ElementMapper) => () => void;
};

/**
 * A {@link PluginRegistrar} for a manager with no host (a unit test of the manager or of one
 * plugin): each register call a plugin's committed set makes goes to its sink, with the
 * plugin's id; a method with no sink registers nothing and returns a no-op disposer. It has
 * no host members: a plugin that reads `ctx.host`, `ctx.queryClient` or `ctx.panels` throws,
 * naming the member; test such a plugin on a test host.
 */
export function createSinkRegistrar({
    sinks,
    ...facts
}: Omit<PluginRegistrar, "contextFor"> & {
    readonly sinks: RegistrationSinks;
}): PluginRegistrar {
    return {
        ...facts,
        contextFor: (pluginId) =>
            new Proxy({} as ContributionContext, {
                get: (_target, member) => {
                    if (typeof member === "symbol") return undefined;
                    if (!isRegisterMethod(member))
                        throw new Error(
                            `[createSinkRegistrar]: no host member "${member}": a sink registrar has no host; test a plugin that reads ctx.${member} on a test host (createTestHost)`,
                        );
                    const sink = sinks[member as keyof CommitTarget] as
                        | ((pluginId: string, ...args: unknown[]) => () => void)
                        | undefined;
                    return (...args: unknown[]) => (sink ? sink(pluginId, ...args) : noop);
                },
            }),
    };
}
