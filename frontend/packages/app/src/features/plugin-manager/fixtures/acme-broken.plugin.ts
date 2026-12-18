// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { definePlugin } from "@opencop/contributions/plugin";

/** A loader-test fixture: a plugin that imports but whose `install` throws. */
export default definePlugin({
    manifest: {
        id: "acme.broken-plugin",
        name: "acme.broken-plugin",
        version: "1.0.0",
    },
    install: () => {
        throw new Error("install broke");
    },
});
