// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import Logger from "js-logger";
import { noop } from "lodash";
import { createJournal, type Host, type NativeSubject } from "@opencop/contributions/host";
import { nativeOwner } from "@opencop/contributions/containment";
import { installLassoSelection } from "~/plugins/lasso/install-lasso-selection";
import { installShapes } from "~/plugins/shapes/install-shapes";
import { installMediaIcons } from "~/plugins/media-icons/install-media-icons";
import { installMeasure } from "~/plugins/measure/install-measure";
import { installWatchbox } from "~/plugins/watchbox/install-watchbox";
import { WATCHBOX_OWNER_ID } from "~/plugins/watchbox/watchbox-ids.const";
import { installEvents } from "~/features/events/install-events";
import { installSelection } from "~/features/selection/install-selection";
import { attachHoverResponses } from "~/features/map/hover-responses";
import { attachPanelToolPolicy } from "~/features/mapbar/panel-tool.policy";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

const logger = Logger.get("plugins");

/**
 * The native plugins, in install order. The one host file allowed to name them.
 * A subject that ships as a plugin is absent: it installs through the plugin
 * manager instead, with the same `install(ctx)` shape.
 */
const NATIVE_SUBJECTS: readonly NativeSubject[] = [
    { id: "opencop.shapes", install: installShapes },
    { id: "opencop.lasso", install: installLassoSelection },
    { id: "opencop.media-icons", install: installMediaIcons },
    { id: "opencop.measure", install: installMeasure },
    { id: WATCHBOX_OWNER_ID, install: installWatchbox },
];

/** The native plugins' owner ids. No plugin may load under one of them. */
export const NATIVE_SUBJECT_IDS: readonly string[] = NATIVE_SUBJECTS.map(({ id }) => id);

/** The native plugin holding owner id `id`, or `undefined`: installs exactly what app start installs. */
export function nativeSubject(id: string): NativeSubject | undefined {
    return NATIVE_SUBJECTS.find((candidate) => candidate.id === id);
}

/**
 * Host features that react to the interaction session or to hover. They attach
 * here, on the same lifetime as the subjects, but are not subjects: they register no
 * contribution and get no record, and a throw from one is a host defect.
 */
const HOST_INSTALLERS: ReadonlyArray<(host: Host, interaction: InteractionRuntime) => () => void> =
    [
        (_host, interaction) => installEvents(interaction),
        (_host, interaction) => installSelection(interaction),
        (host) => attachHoverResponses(host.registries.pickResponses),
        (host, interaction) => attachPanelToolPolicy(interaction, host.registries.panels),
    ];

/** What an installation runs on. */
interface Installation {
    readonly host: Host;
    readonly interaction: InteractionRuntime;
}

let state: "idle" | "installing" | "installed" = "idle";
let dispose: () => void = noop;
/** The host and runtime the current installation runs on, so HMR re-seats the natives on them. */
let installedOn: Installation | undefined;
/** Set on the old copy of this module once HMR has replaced it, so it never installs again. */
let retired = false;

/**
 * Composition root: installs every native subject — each self-registers its
 * tools, renderers, stores and pick responses through its own context, as the
 * plugin loader calls a plugin's `install(ctx)` — then the host installers.
 *
 * A subject that fails is rolled back, recorded and logged (see
 * `installNativeSubjects`); the others and the host installers install anyway.
 *
 * Idempotent: a repeat call returns the same disposer. Disposing removes every
 * registration this made, closes every realtime subscription a native opened through
 * its host services, and lets a later call install again — the path for
 * HMR, tests and an unmount of the authenticated app.
 */
export function installBuiltInSubjects(host: Host, interaction: InteractionRuntime): () => void {
    if (retired || state !== "idle") return dispose;
    state = "installing";
    installedOn = { host, interaction };
    const disposeSubjects = host.natives.install(NATIVE_SUBJECTS, (id) =>
        host.contextFor(nativeOwner(id)),
    );
    const installers = createJournal();
    dispose = () => {
        for (const error of installers.rollback())
            logger.error("[native-install]: host undo threw:", error);
        disposeSubjects();
        for (const { id } of NATIVE_SUBJECTS) {
            try {
                host.registries.services.releaseOwner(nativeOwner(id));
            } catch (error) {
                logger.error("[native-install]: host services release threw:", error);
            }
        }
        state = "idle";
        dispose = noop;
    };
    try {
        for (const install of HOST_INSTALLERS) installers.add(install(host, interaction));
    } finally {
        state = "installed";
    }
    return dispose;
}

// Editing an installer re-runs this module, which accepts its own updates so
// that the dispose hook below runs. The old copy retires its installation and
// stops installing; the new copy re-seats the natives from the new code at once,
// because the component that first installed them does not re-run under Fast
// Refresh.
if (import.meta.hot) {
    import.meta.hot.accept();
    import.meta.hot.dispose((data: { reinstall?: Installation }) => {
        data.reinstall = state !== "idle" ? installedOn : undefined;
        dispose();
        retired = true;
    });
    // Vitest defines `import.meta.hot` without `data`.
    const data = import.meta.hot.data as { reinstall?: Installation } | undefined;
    if (data?.reinstall) installBuiltInSubjects(data.reinstall.host, data.reinstall.interaction);
}
