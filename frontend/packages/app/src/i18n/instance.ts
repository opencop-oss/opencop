// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { addHostFormatters } from "@opencop/ui";

/**
 * The app's i18n instance, started with no strings: every namespace — the host's own
 * `translation`, those of the packages every host registers, each plugin's — is added through
 * the app host's translation registry. Import `~/i18n/config` for the instance with the host's
 * namespaces registered.
 */
i18n.use(initReactI18next).init({
    resources: {},
    lng: localStorage.getItem("language") ?? "en",
    fallbackLng: "en",
    interpolation: {
        escapeValue: false,
    },
});

addHostFormatters(i18n);

export { i18n };
