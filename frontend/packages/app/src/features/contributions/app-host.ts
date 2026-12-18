// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { createHost, OWNER_COMPOSITION, type Host } from "@opencop/contributions/host";
import { createAppHostServices } from "~/features/contributions/app-host-services";
import { createInteractionRuntime } from "~/features/map/interaction-runtime/create";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";
import { HOST_NAMESPACE, NATIVE_OWNER_IDS } from "@opencop/contributions/validation";
import { milStdTranslations } from "@opencop/mil-std-core/translations";
import { i18n } from "~/i18n/instance";
import en from "~/locales/en/translation.json";
import fr from "~/locales/fr/translation.json";
import tw from "~/locales/tw/translation.json";
import { useMapbarStore } from "~/features/mapbar/mapbar.store";
import { useMapStore } from "~/features/map/core/map.store";
import { queryClient } from "~/queryClient";
import { HOST_PANEL_IDS } from "~/features/mapbar/host-panel-ids.const";
import { subscribeFeature } from "~/features/admin/runtime-features/runtime-feature.subscribe";
import { isRuntimeFeatureId } from "~/features/admin/runtime-features/runtime-features.manifest";
import { getPluginOrder } from "~/features/plugin-manager/plugin-records";

/**
 * Build a host the way the app runs one: its i18n instance, its mapbar, its runtime features,
 * the map's selection acts and its host services over `interaction`, the interaction runtime
 * its map runs. The composition root builds one ({@link appHost}) and hands it to what it
 * constructs; a test builds its own.
 *
 * Its translations are the app's own `translation` and the MIL-STD plugins' shared
 * vocabulary (`mil-std`, `mil-std-catalog`), which either plugin reads by prefix whichever
 * of them is loaded.
 */
export function createAppHost(interaction: InteractionRuntime): Host {
    return createHost({
        containment: { log: Logger.get("plugins") },
        i18n,
        // The mapbar: its own panel ids, and how a contributed panel is opened.
        panelSwitch: {
            hostPanelIds: HOST_PANEL_IDS,
            open: (id) => useMapbarStore.getState().openPanel(id),
        },
        // The caller's runtime features, read from app metadata: any frontend flag or backend
        // feature this build declares, and nothing else.
        features: {
            subscribe: (feature, onChange) => {
                if (!isRuntimeFeatureId(feature))
                    throw new Error(
                        `[feature]: refused: "${feature}" is not a runtime feature this build declares.`,
                    );
                return subscribeFeature(feature, onChange, queryClient);
            },
        },
        // The map's selection acts, as the map manager records them.
        selectionActs: {
            subscribe: (listener) =>
                useMapStore.subscribe((state, previous) => {
                    if (state.selectionAct && state.selectionAct !== previous.selectionAct)
                        listener(state.selectionAct);
                }),
        },
        queryClient,
        // The legacy type names' owners, and the owner precedence: natives first, then the
        // plugins in the plugin index's order (its plugin-order file, then the rest by id).
        ...OWNER_COMPOSITION,
        ownerPrecedence: () => [...NATIVE_OWNER_IDS, ...getPluginOrder()],
        services: createAppHostServices(interaction),
        translations: [
            { namespace: HOST_NAMESPACE, resources: { en, fr, tw } },
            ...milStdTranslations,
        ],
    });
}

/**
 * The app's one interaction runtime and its one host, built at module scope so they survive
 * StrictMode and Fast Refresh. Only the composition root imports them (a lint rule pins this):
 * everything else is handed them, as an argument or through `useAppHost()` and
 * `useInteractionRuntime()`.
 */
export const appInteraction: InteractionRuntime = createInteractionRuntime();

/** The app's one host; see {@link appInteraction}. */
export const appHost: Host = createAppHost(appInteraction);
