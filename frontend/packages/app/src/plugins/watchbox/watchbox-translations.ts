// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { translationsFrom } from "@opencop/contributions";

const [bundle, ...others] = translationsFrom(
    import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
);
// Exported as one bundle, so a second namespace file here would never be registered.
if (others.length > 0)
    throw new Error(
        `The watchbox registers one namespace, ${bundle.namespace}; found ${others.map(({ namespace }) => namespace).join(", ")} too`,
    );

/** The watchbox subject's strings, which its install registers before anything that names them. */
export const watchboxTranslations = bundle;
