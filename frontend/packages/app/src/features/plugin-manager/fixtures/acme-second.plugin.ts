// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { definePlugin } from "@opencop/contributions/plugin";

/** A loader-test fixture: a well-formed plugin the loader imports by URL. */
export default definePlugin({
    manifest: {
        id: "acme.second-plugin",
        name: "acme.second-plugin",
        version: "1.0.0",
    },
    install: (ctx) => ctx.registerElementMapper({ type: "thing", map: () => [] }),
});
