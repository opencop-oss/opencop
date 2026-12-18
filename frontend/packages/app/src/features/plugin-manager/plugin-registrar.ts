// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { Host, PluginRegistrar } from "@opencop/contributions/host";
import { pluginRecordRegistry } from "./plugin-records";
import { NATIVE_SUBJECT_IDS } from "~/features/contributions/install-built-in-subjects";

/**
 * Build the registrar a {@link PluginManager} on `host` loads plugins through: the app's
 * reserved owner ids and its record mirror for `/admin/plugins`. The manager itself imports
 * no host source.
 */
export function createPluginRegistrar(host: Host): PluginRegistrar {
    return host.pluginRegistrar({
        // From the composition root, the one file that names the native subjects;
        // a second list of their ids would drift from it.
        reservedOwnerIds: NATIVE_SUBJECT_IDS,
        // Mirrored for `/admin/plugins`; the manager itself keeps no global state.
        onRecordsChange: (records) => pluginRecordRegistry.replace(records),
    });
}
