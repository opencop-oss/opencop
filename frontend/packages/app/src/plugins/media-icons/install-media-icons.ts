// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { cachedImage } from "@opencop/ui";
import { MediaIcon } from "@opencop/elements";
import { translationsFrom, type PluginContributionContext } from "@opencop/contributions";
import { createMediaIconResolver } from "./media-icon";
import { createMediaIconMapper } from "./media-icon.mapper";
import { MEDIA_ICON_DECODERS } from "./media-icon-decoders";

/**
 * The media-icon subject: points drawn as an imported image. It contributes only
 * a mapper for the `media-icon` element type — there is no draw tool (you
 * don't draw a media icon), so its elements get the host's generic edit. Same
 * one-context registration shape as every other subject.
 */
export function installMediaIcons(ctx: PluginContributionContext): void {
    for (const bundle of translationsFrom(
        import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
    ))
        ctx.registerTranslations(bundle);
    ctx.registerElementType(MEDIA_ICON_DECODERS);
    // One resolver per install: its cache goes with the registrations that read it.
    const resolve = createMediaIconResolver();
    ctx.registerElementMapper({
        ...createMediaIconMapper(resolve),
        // The thumbnail is the image itself, loaded once per URL.
        preview: (element) =>
            MediaIcon.is(element) ? cachedImage(resolve(MediaIcon.getHref(element)).url) : null,
        textSetting: { labelKey: "media-icons:textLabels.mediaIcon" },
    });
}
