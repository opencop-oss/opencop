// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { Element } from "@opencop/elements";
import { TEXT_TOGGLE_LAYOUT, type ElementMapper } from "@opencop/contributions";
import {
    contributionsIn,
    resolveLayout,
    type ElementMapperEntry,
} from "@opencop/contributions/host";
import type { Host } from "@opencop/contributions/host";
import { useAppHost } from "./HostContext";
import { ownsElement } from "./element-type-registry";

export type { ElementMapperEntry };

const mappersCache = new WeakMap<
    readonly ElementMapperEntry[],
    readonly ElementMapper<Element, unknown>[]
>();

/** Every registered mapper, contained. A stable array between registry changes. */
export function getElementMappers(host: Host): readonly ElementMapper<Element, unknown>[] {
    const entries = host.registries.elementMappers.getEntries();
    let mappers = mappersCache.get(entries);
    if (!mappers) {
        mappers = entries.map((entry) => entry.mapper);
        mappersCache.set(entries, mappers);
    }
    return mappers;
}

/** The mapper drawing `type`, or `undefined` when nothing does. */
export function mapperFor(host: Host, type: string): ElementMapper<Element, unknown> | undefined {
    return host.registries.elementMappers.getEntries().find((entry) => entry.mapper.type === type)
        ?.mapper;
}

/**
 * The element's thumbnail from its type's mapper, or null for none. An element whose type no
 * owner holds (`ownsElement`) has none: a mapper never receives one.
 */
export function resolveElementPreview(host: Host, element: Element): CanvasImageSource | null {
    if (!ownsElement(host, element)) return null;
    return mapperFor(host, element.type)?.preview?.(element) ?? null;
}

export interface TextSetting {
    readonly type: string;
    readonly labelKey: string;
}

const textSettingsCache = new WeakMap<readonly ElementMapperEntry[], readonly TextSetting[]>();

/**
 * The element types whose text the operator can toggle, from their mappers'
 * `textSetting`, laid out by `TEXT_TOGGLE_LAYOUT`: owner by owner, each in its own order. A
 * stable array between registry changes.
 */
export function getTextSettings(host: Host): readonly TextSetting[] {
    const entries = host.registries.elementMappers.getEntries();
    const cached = textSettingsCache.get(entries);
    if (cached) return cached;
    const settings = contributionsIn(
        resolveLayout(
            TEXT_TOGGLE_LAYOUT,
            entries.flatMap(({ ownerId, mapper: { type, textSetting } }) =>
                textSetting
                    ? [
                          {
                              id: type,
                              ownerId,
                              placement: textSetting.placement,
                              value: { type, labelKey: textSetting.labelKey },
                          },
                      ]
                    : [],
            ),
            host.registries.ownerPrecedence,
        ),
    );
    textSettingsCache.set(entries, settings);
    return settings;
}

export function useTextSettings(): readonly TextSetting[] {
    const host = useAppHost();
    return useSyncExternalStore(host.registries.elementMappers.subscribe, () =>
        getTextSettings(host),
    );
}
